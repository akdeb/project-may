// Deepgram Flux TTS (/v2/speak) over one WebSocket kept open for the whole call, so no reply
// pays a handshake. Each sentence is sent as Speak + Flush; audio arrives as raw 24 kHz PCM.
import { Buffer } from 'node:buffer';
import { deepgramApiKey, defaultDeepgramVoice, SAMPLE_RATE } from '../../../utils.ts';
import { AsyncQueue, env, type TtsProvider, type TtsSession, type TtsUtterance } from '../types.ts';

const CONNECT_TIMEOUT_MS = 10000;

// A voice is a model string such as `flux-hannah-en`, or a bare name (`hannah`).
export const normalizeDeepgramVoice = (voice?: string | null) => {
    const v = (voice || defaultDeepgramVoice).trim().toLowerCase();
    return /^(flux|aura)-/.test(v) ? v : `flux-${v}-en`;
};

type Pending = { q: AsyncQueue<Buffer>; flushesSent: number; flushesDone: number; ended: boolean };

export const deepgramTts: TtsProvider = {
    id: 'deepgram',
    async open(voice): Promise<TtsSession> {
        if (!deepgramApiKey) throw new Error('DEEPGRAM_API_KEY is not set');
        const apiKey = deepgramApiKey;
        // DEEPGRAM_TTS_VOICE overrides every character's voice.
        const model = normalizeDeepgramVoice(env('DEEPGRAM_TTS_VOICE') || voice);
        const params = new URLSearchParams({ model, encoding: 'linear16', sample_rate: String(SAMPLE_RATE) });
        // Optional: speed 0.5-1.5 (0.05 steps), expressivity -2..2 (beta, fixed per connection).
        const speed = env('DEEPGRAM_TTS_SPEED');
        const expressivity = env('DEEPGRAM_TTS_EXPRESSIVITY');
        if (speed) params.set('speed', speed);
        if (expressivity) params.set('expressivity', expressivity);
        const url = `wss://api.deepgram.com/v2/speak?${params}`;

        let sock: WebSocket | null = null;
        let ready = false;
        let frames: string[] = []; // waiting for Connected
        let active: Pending | null = null;
        let closed = false;

        const finishIfDone = (p: Pending) => {
            if (p.ended && p.flushesDone >= p.flushesSent) p.q.end();
        };
        const flushDone = () => {
            if (!active) return;
            active.flushesDone++;
            finishIfDone(active);
        };

        const connect = (): Promise<void> => {
            const s = new WebSocket(url, { headers: { Authorization: `Token ${apiKey}` } } as any);
            s.binaryType = 'arraybuffer';
            sock = s;
            ready = false;
            return new Promise<void>((resolve, reject) => {
                s.addEventListener('message', (ev) => {
                    if (sock !== s) return; // a retired socket (after cancel)
                    if (typeof ev.data !== 'string') {
                        if (active) active.q.push(Buffer.from(ev.data as ArrayBuffer));
                        return;
                    }
                    let msg: any;
                    try {
                        msg = JSON.parse(ev.data);
                    } catch {
                        return;
                    }
                    switch (msg.type) {
                        case 'Connected':
                            ready = true;
                            for (const f of frames) s.send(f);
                            frames = [];
                            resolve();
                            break;
                        case 'SpeechMetadata': // one per Flush, after its audio
                            flushDone();
                            break;
                        case 'Warning':
                            // A flush that rendered nothing still counts, or the reply would hang.
                            if (msg.code === 'NO_SYNTHESIZABLE_TEXT' || msg.code === 'NO_ACTIVE_SPEECH') flushDone();
                            else console.warn('Deepgram TTS warning:', msg);
                            break;
                        case 'Error':
                            console.error('Deepgram TTS error:', msg);
                            break;
                    }
                });
                s.addEventListener('error', () => reject(new Error('Deepgram TTS socket error')));
                s.addEventListener('close', (ev) => {
                    reject(new Error(`Deepgram TTS closed before Connected (${ev.code})`));
                    if (sock !== s) return;
                    sock = null;
                    ready = false;
                    // Don't leave a reply hanging on a dead socket.
                    if (active) active.q.end();
                    // Reconnect now so the next reply doesn't pay the handshake.
                    if (!closed) connect().catch(() => {});
                });
            });
        };

        const send = (frame: Record<string, unknown>) => {
            if (closed) return;
            if (!sock || sock.readyState > WebSocket.OPEN) connect().catch(() => {});
            const data = JSON.stringify(frame);
            if (ready && sock?.readyState === WebSocket.OPEN) sock.send(data);
            else frames.push(data);
        };

        await Promise.race([
            connect(),
            new Promise<void>((_, rej) => setTimeout(() => rej(new Error('Deepgram TTS connection timeout')), CONNECT_TIMEOUT_MS)),
        ]);

        return {
            utterance(): TtsUtterance {
                const p: Pending = { q: new AsyncQueue<Buffer>(), flushesSent: 0, flushesDone: 0, ended: false };
                active = p;
                return {
                    say(text) {
                        if (active !== p || p.ended) return;
                        // Text is concatenated verbatim, so keep a trailing space between sentences.
                        send({ type: 'Speak', text: text + ' ' });
                        send({ type: 'Flush' });
                        p.flushesSent++;
                    },
                    end() {
                        p.ended = true;
                        finishIfDone(p);
                    },
                    cancel() {
                        if (active === p) active = null;
                        if (p.flushesSent > p.flushesDone) {
                            // Queued turns may still be rendering: retire this socket so none of
                            // their audio leaks into the next reply, and open a fresh one now.
                            const old = sock;
                            frames = [];
                            sock = null;
                            ready = false;
                            if (old?.readyState === WebSocket.OPEN) old.send(JSON.stringify({ type: 'Interrupt' }));
                            setTimeout(() => old?.close(), 200);
                            if (!closed) connect().catch(() => {});
                        }
                        p.q.clear();
                        p.q.end();
                    },
                    audio: p.q,
                };
            },
            close() {
                closed = true;
                const s = sock;
                sock = null;
                if (s?.readyState === WebSocket.OPEN) s.send(JSON.stringify({ type: 'Close' }));
                setTimeout(() => s?.close(), 500);
            },
        };
    },
};
