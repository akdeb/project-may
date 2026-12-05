// Gradium streaming STT (wss://api.gradium.ai/api/speech/asr). One socket for the whole call.
//
// Gradium has no "end of turn" message. Every 80 ms it sends a `step` with semantic VAD:
// the probability that the speaker stays quiet over the next 0.5 / 1 / 2 / 3 s. Following
// Gradium's turn-taking recipe, a turn ends after a few steps in a row above the threshold;
// we then send `flush` so any words still in the model's delay window come out, and the
// `flushed` reply is the moment we hand the turn to the LLM.
import { Buffer } from 'node:buffer';
import { gradiumApiKey, gradiumWsBase } from '../../../utils.ts';
import { env, MIC_RATE, type SttEvents, type SttProvider, type SttSession } from '../types.ts';

const MODEL = env('GRADIUM_STT_MODEL') ?? 'default';
const LANGUAGE = env('GRADIUM_STT_LANGUAGE') ?? 'en'; // en, fr, de, es, pt, or "any"
// Model lookahead in 80 ms frames. Lower = words arrive sooner, higher = more accurate.
const DELAY_IN_FRAMES = env('GRADIUM_STT_DELAY_IN_FRAMES');
// Which VAD horizon to watch (seconds; default: the longest the server sends, as in the
// recipe), how sure it must be, and for how many consecutive 80 ms steps.
const TURN_HORIZON_S = env('GRADIUM_TURN_HORIZON_S');
const TURN_THRESHOLD = Number(env('GRADIUM_TURN_THRESHOLD') ?? '0.5');
const TURN_STEPS = Number(env('GRADIUM_TURN_STEPS') ?? '3');
const CHUNK_BYTES = (MIC_RATE * 2 * 80) / 1000; // 80 ms of 16 kHz PCM16 = 2560 bytes
const MAX_BACKLOG_BYTES = MIC_RATE * 2 * 5; // audio kept while (re)connecting: 5 s

type VadHorizon = { horizon_s: number; inactivity_prob: number };

const pickHorizon = (vad: VadHorizon[]): VadHorizon | undefined => {
    if (!vad?.length) return undefined;
    if (!TURN_HORIZON_S) return vad[vad.length - 1];
    const want = Number(TURN_HORIZON_S);
    return vad.reduce((a, b) => (Math.abs(b.horizon_s - want) < Math.abs(a.horizon_s - want) ? b : a));
};

export const gradiumStt: SttProvider = {
    id: 'gradium',
    open(events: SttEvents): Promise<SttSession> {
        if (!gradiumApiKey) return Promise.reject(new Error('GRADIUM_API_KEY is not set'));
        const apiKey = gradiumApiKey;
        const setup = JSON.stringify({
            type: 'setup',
            model_name: MODEL,
            input_format: `pcm_${MIC_RATE}`,
            json_config: {
                language: LANGUAGE,
                ...(DELAY_IN_FRAMES ? { delay_in_frames: Number(DELAY_IN_FRAMES) } : {}),
            },
        });

        let sock: WebSocket | null = null;
        let ready = false;
        let closed = false;
        let retries = 0;
        let buf: Buffer = Buffer.alloc(0); // < 80 ms, or a backlog while not ready

        // Turn state
        let words: string[] = [];
        let quietSteps = 0;
        let flushId = 0;
        let awaitingFlush = 0; // flush_id we are waiting on, 0 = none

        const resetTurn = () => {
            words = [];
            quietSteps = 0;
            awaitingFlush = 0;
        };

        const sendAudio = (s: WebSocket, pcm: Buffer) => s.send(JSON.stringify({ type: 'audio', audio: pcm.toString('base64') }));

        const drain = () => {
            const s = sock;
            if (!ready || !s || s.readyState !== WebSocket.OPEN) return;
            while (buf.length >= CHUNK_BYTES) {
                sendAudio(s, buf.subarray(0, CHUNK_BYTES));
                buf = buf.subarray(CHUNK_BYTES);
            }
        };

        const endTurn = () => {
            const text = words.join(' ').replace(/\s+/g, ' ').trim();
            resetTurn();
            events.onTurn(text);
        };

        const connect = (): Promise<void> => {
            const s = new WebSocket(`${gradiumWsBase}/speech/asr`, { headers: { 'x-api-key': apiKey } } as any);
            sock = s;
            ready = false;
            return new Promise<void>((resolve, reject) => {
                s.addEventListener('open', () => s.send(setup));
                s.addEventListener('message', (ev) => {
                    if (sock !== s || typeof ev.data !== 'string') return;
                    let msg: any;
                    try {
                        msg = JSON.parse(ev.data);
                    } catch {
                        return;
                    }
                    switch (msg.type) {
                        case 'ready':
                            ready = true;
                            retries = 0;
                            resetTurn(); // a turn cut by a reconnect starts over
                            console.log(`[stt gradium] ready ${msg.request_id ?? ''} delay_in_frames=${msg.delay_in_frames ?? '?'}`);
                            drain();
                            resolve();
                            break;
                        case 'text': {
                            const t = typeof msg.text === 'string' ? msg.text.trim() : '';
                            if (!t) break;
                            words.push(t);
                            quietSteps = 0;
                            events.onPartial(words.join(' '));
                            break;
                        }
                        case 'step':
                        case 'vad': {
                            if (awaitingFlush || !words.length) break;
                            const h = pickHorizon(msg.vad);
                            if (!h) break;
                            quietSteps = h.inactivity_prob > TURN_THRESHOLD ? quietSteps + 1 : 0;
                            if (quietSteps >= TURN_STEPS) {
                                awaitingFlush = ++flushId;
                                events.onEndOfSpeech?.();
                                s.send(JSON.stringify({ type: 'flush', flush_id: awaitingFlush }));
                            }
                            break;
                        }
                        case 'flushed':
                            if (awaitingFlush && msg.flush_id === awaitingFlush) endTurn();
                            break;
                        case 'error':
                            console.error('Gradium STT error:', msg);
                            break;
                        case 'log':
                            console.warn('Gradium STT log:', msg);
                            break;
                    }
                });
                s.addEventListener('error', () => reject(new Error('Gradium STT socket error')));
                s.addEventListener('close', (ev) => {
                    reject(new Error(`Gradium STT closed (${ev.code} ${ev.reason})`));
                    if (sock !== s || closed) return;
                    ready = false;
                    // Sessions have a maximum length: reconnect, keeping mic audio meanwhile.
                    if (retries++ < 5) {
                        console.warn(`Gradium STT closed (${ev.code} ${ev.reason}), reconnecting`);
                        setTimeout(() => !closed && connect().catch(() => {}), 300 * retries);
                    }
                });
            });
        };

        const session: SttSession = {
            push(pcm) {
                if (closed) return;
                buf = buf.length ? Buffer.concat([buf, pcm]) : pcm;
                if (buf.length > MAX_BACKLOG_BYTES) buf = buf.subarray(buf.length - MAX_BACKLOG_BYTES);
                drain();
            },
            close() {
                closed = true;
                const s = sock;
                if (s?.readyState === WebSocket.OPEN) s.send(JSON.stringify({ type: 'end_of_stream' }));
                setTimeout(() => s?.close(), 500);
            },
        };
        return connect().then(() => session);
    },
};
