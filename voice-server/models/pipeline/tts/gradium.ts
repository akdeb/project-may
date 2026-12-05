// Gradium streaming TTS (wss://api.gradium.ai/api/speech/tts).
//
// One socket stays open for the call, and each spoken reply is its own multiplexed request
// (`client_req_id`, `close_ws_on_eos: false`), so no reply pays a handshake. The request's
// setup goes out the moment the reply starts, which overlaps Gradium's `ready` with the
// LLM's first token. Sentences are sent as they are written, each ending in `<flush>` so the
// first one is spoken right away. Audio comes back as base64 24 kHz PCM16 (`pcm_24000`).
//
// Gradium has no cancel message, so barge-in follows its docs: drop the socket (and the
// audio still rendering on it) and open a fresh one for the next reply.
import { Buffer } from 'node:buffer';
import { defaultGradiumVoice, gradiumApiKey, gradiumWsBase, SAMPLE_RATE } from '../../../utils.ts';
import { AsyncQueue, env, type TtsProvider, type TtsSession, type TtsUtterance } from '../types.ts';

const MODEL = env('GRADIUM_TTS_MODEL') ?? 'default';
// Optional voice controls as JSON, e.g. {"padding_bonus": -1, "temp": 0.6}
const JSON_CONFIG = env('GRADIUM_TTS_JSON_CONFIG');

type Request = { id: string; q: AsyncQueue<Buffer>; ready: boolean; pending: string[]; ended: boolean };

export const gradiumTts: TtsProvider = {
    id: 'gradium',
    async open(voice): Promise<TtsSession> {
        if (!gradiumApiKey) throw new Error('GRADIUM_API_KEY is not set');
        const apiKey = gradiumApiKey;
        // GRADIUM_TTS_VOICE overrides every character's voice (e.g. a custom clone id).
        const voiceId = env('GRADIUM_TTS_VOICE') || voice || defaultGradiumVoice;
        let jsonConfig: unknown;
        if (JSON_CONFIG) {
            try {
                jsonConfig = JSON.parse(JSON_CONFIG);
            } catch {
                console.warn('GRADIUM_TTS_JSON_CONFIG is not valid JSON, ignoring it');
            }
        }

        let sock: WebSocket | null = null;
        let opened: Promise<void> = Promise.resolve();
        let active: Request | null = null;
        let closed = false;
        let seq = 0;

        const sendNow = (frame: Record<string, unknown>) => {
            if (sock?.readyState === WebSocket.OPEN) sock.send(JSON.stringify(frame));
        };

        const connect = (): Promise<void> => {
            const s = new WebSocket(`${gradiumWsBase}/speech/tts`, { headers: { 'x-api-key': apiKey } } as any);
            sock = s;
            opened = new Promise<void>((resolve, reject) => {
                s.addEventListener('open', () => resolve());
                s.addEventListener('error', () => reject(new Error('Gradium TTS socket error')));
                s.addEventListener('message', (ev) => {
                    if (sock !== s || typeof ev.data !== 'string') return; // retired socket
                    let msg: any;
                    try {
                        msg = JSON.parse(ev.data);
                    } catch {
                        return;
                    }
                    const r = active;
                    if (!r || msg.client_req_id !== r.id) return; // audio of a cancelled reply
                    switch (msg.type) {
                        case 'ready':
                            r.ready = true;
                            for (const f of r.pending) s.send(f);
                            r.pending = [];
                            break;
                        case 'audio':
                            if (typeof msg.audio === 'string' && msg.audio) r.q.push(Buffer.from(msg.audio, 'base64'));
                            break;
                        case 'end_of_stream':
                            active = null;
                            r.q.end();
                            break;
                        case 'error':
                            console.error('Gradium TTS error:', msg);
                            active = null;
                            r.q.end();
                            break;
                    }
                });
                s.addEventListener('close', (ev) => {
                    reject(new Error(`Gradium TTS closed (${ev.code} ${ev.reason})`));
                    if (sock !== s) return;
                    sock = null;
                    if (ev.code !== 1000) console.warn(`Gradium TTS closed (${ev.code} ${ev.reason})`);
                    // Don't leave a reply hanging on a dead socket.
                    if (active) {
                        active.q.end();
                        active = null;
                    }
                    if (!closed) connect().catch(() => {});
                });
            });
            return opened;
        };

        const ensureSocket = () => {
            if (!closed && (!sock || sock.readyState > WebSocket.OPEN)) connect().catch(() => {});
        };

        await connect();

        return {
            utterance(): TtsUtterance {
                ensureSocket();
                const r: Request = { id: `elato-${++seq}`, q: new AsyncQueue<Buffer>(), ready: false, pending: [], ended: false };
                active = r;
                const setup = {
                    type: 'setup',
                    model_name: MODEL,
                    voice_id: voiceId,
                    output_format: `pcm_${SAMPLE_RATE}`,
                    close_ws_on_eos: false,
                    client_req_id: r.id,
                    ...(jsonConfig ? { json_config: jsonConfig } : {}),
                };
                // The socket may still be opening (right after a barge-in).
                opened.then(() => active === r && sendNow(setup)).catch(() => {
                    if (active === r) {
                        active = null;
                        r.q.end();
                    }
                });

                const send = (frame: Record<string, unknown>) => {
                    if (active !== r) return;
                    const data = JSON.stringify({ ...frame, client_req_id: r.id });
                    if (r.ready && sock?.readyState === WebSocket.OPEN) sock.send(data);
                    else r.pending.push(data);
                };
                return {
                    say(text) {
                        if (r.ended) return;
                        // `<...>` is Gradium's tag syntax (<flush>, <break />): keep model text out of it.
                        const clean = text.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim();
                        if (clean) send({ type: 'text', text: `${clean} <flush>` });
                    },
                    end() {
                        if (r.ended) return;
                        r.ended = true;
                        send({ type: 'end_of_stream' });
                    },
                    cancel() {
                        r.ended = true;
                        r.pending = [];
                        r.q.clear();
                        r.q.end();
                        if (active !== r) return; // already finished
                        active = null;
                        // Retire the socket so the rest of this reply never plays, and open
                        // the next one now so the following reply doesn't wait on it.
                        const old = sock;
                        sock = null;
                        old?.close();
                        if (!closed) connect().catch(() => {});
                    },
                    audio: r.q,
                };
            },
            keepAlive: ensureSocket,
            close() {
                closed = true;
                const s = sock;
                sock = null;
                if (s?.readyState === WebSocket.OPEN) s.send(JSON.stringify({ type: 'end_of_stream' }));
                setTimeout(() => s?.close(), 500);
            },
        };
    },
};
