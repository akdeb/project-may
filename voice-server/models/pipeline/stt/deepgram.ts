// Deepgram Flux (/v2/listen): conversational STT with built-in end-of-turn detection, so no
// local VAD is needed. One socket for the whole call.
import { Buffer } from 'node:buffer';
import { deepgramApiKey } from '../../../utils.ts';
import { env, MIC_RATE, type SttEvents, type SttProvider, type SttSession } from '../types.ts';

const MODEL = env('DEEPGRAM_STT_MODEL') ?? 'flux-general-en'; // or flux-general-multi
const MIN_CHUNK_BYTES = (MIC_RATE * 2 * 80) / 1000; // Deepgram recommends ~80 ms frames
// The device stops streaming its mic while the agent talks, and /v2/listen has no KeepAlive
// message, so a quiet socket gets a little silence to stay open.
const SILENCE_AFTER_MS = 2000;
const SILENCE = Buffer.alloc(MIN_CHUNK_BYTES);

export const deepgramStt: SttProvider = {
    id: 'deepgram',
    open(events: SttEvents): Promise<SttSession> {
        if (!deepgramApiKey) return Promise.reject(new Error('DEEPGRAM_API_KEY is not set'));
        const apiKey = deepgramApiKey;
        const params = new URLSearchParams({
            model: MODEL,
            encoding: 'linear16',
            sample_rate: String(MIC_RATE),
            // Confidence needed to end a turn (0.5-1.0). Lower = snappier, higher = fewer cut-offs.
            eot_threshold: env('DEEPGRAM_EOT_THRESHOLD') ?? '0.7',
            // End the turn after this much silence even if the model is unsure.
            eot_timeout_ms: env('DEEPGRAM_EOT_TIMEOUT_MS') ?? '3000',
        });
        for (const k of (env('DEEPGRAM_KEYTERMS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
            params.append('keyterm', k);
        }
        const url = `wss://api.deepgram.com/v2/listen?${params}`;

        let sock: WebSocket | null = null;
        let ready = false;
        let closed = false;
        let retries = 0;
        let lastTurnIndex = -1;
        let lastSentAt = Date.now();
        let buf: Buffer = Buffer.alloc(0);

        const keepAlive = setInterval(() => {
            if (ready && sock?.readyState === WebSocket.OPEN && Date.now() - lastSentAt > SILENCE_AFTER_MS) {
                sock.send(SILENCE);
                lastSentAt = Date.now();
            }
        }, 500);

        const connect = (): Promise<void> => {
            const s = new WebSocket(url, { headers: { Authorization: `Token ${apiKey}` } } as any);
            s.binaryType = 'arraybuffer';
            sock = s;
            ready = false;
            return new Promise<void>((resolve, reject) => {
                s.addEventListener('message', (ev) => {
                    if (typeof ev.data !== 'string') return;
                    let msg: any;
                    try {
                        msg = JSON.parse(ev.data);
                    } catch {
                        return;
                    }
                    if (msg.type === 'Connected') {
                        ready = true;
                        retries = 0;
                        lastTurnIndex = -1; // turn_index restarts per connection
                        resolve();
                    } else if (msg.type === 'TurnInfo') {
                        const text = typeof msg.transcript === 'string' ? msg.transcript.trim() : '';
                        if (msg.event === 'EndOfTurn') {
                            if (typeof msg.turn_index === 'number') {
                                if (msg.turn_index <= lastTurnIndex) return;
                                lastTurnIndex = msg.turn_index;
                            }
                            console.log(`[stt deepgram] EndOfTurn trigger=${msg.trigger ?? '?'} conf=${msg.end_of_turn_confidence ?? '?'}`);
                            if (text) events.onPartial(text);
                            events.onTurn(text);
                        } else if (text && (msg.event === 'Update' || msg.event === 'StartOfTurn' || msg.event === 'TurnResumed')) {
                            events.onPartial(text);
                        }
                    } else if (msg.type === 'Error') {
                        console.error('Deepgram STT error:', msg);
                    } else if (msg.type === 'Warning') {
                        console.warn('Deepgram STT warning:', msg);
                    }
                });
                s.addEventListener('error', () => reject(new Error('Deepgram STT socket error')));
                s.addEventListener('close', (ev) => {
                    ready = false;
                    reject(new Error(`Deepgram STT closed (${ev.code})`));
                    if (sock !== s || closed) return;
                    if (retries++ < 5) {
                        console.warn(`Deepgram STT closed (${ev.code} ${ev.reason}), reconnecting`);
                        setTimeout(() => !closed && connect().catch(() => {}), 500 * retries);
                    }
                });
            });
        };

        const session: SttSession = {
            push(pcm) {
                if (!ready || !sock || sock.readyState !== WebSocket.OPEN) return;
                buf = buf.length ? Buffer.concat([buf, pcm]) : pcm;
                if (buf.length >= MIN_CHUNK_BYTES) {
                    sock.send(buf);
                    lastSentAt = Date.now();
                    buf = Buffer.alloc(0);
                }
            },
            close() {
                closed = true;
                clearInterval(keepAlive);
                const s = sock;
                if (s?.readyState === WebSocket.OPEN) s.send(JSON.stringify({ type: 'CloseStream' }));
                setTimeout(() => s?.close(), 500);
            },
        };
        return connect().then(() => session, (err) => {
            clearInterval(keepAlive);
            throw err;
        });
    },
};
