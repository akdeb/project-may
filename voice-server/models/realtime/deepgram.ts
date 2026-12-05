// Deepgram Voice Agent API: one socket that runs Flux STT -> an LLM -> Flux TTS on Deepgram's
// side, with turn-taking, barge-in and function calling handled for us.
//
// The LLM ("think") is any provider Deepgram hosts, billed to the Deepgram key:
//   DEEPGRAM_AGENT_THINK_PROVIDER  anthropic | open_ai | google | deepgram | ...
//   DEEPGRAM_AGENT_THINK_MODEL     e.g. claude-haiku-4-5, gpt-5.4-mini, gemini-3.5-flash
// With SPROUT_MODE (on by default) Sprout's tools, captions and faces work here too.
import { Buffer } from 'node:buffer';
import type { RawData } from 'npm:@types/ws';
import { WebSocket } from 'npm:ws';
import { addConversation, sproutIO } from '../../supabase.ts';
import { createOpusPacketizer, deepgramApiKey, isDev, SAMPLE_RATE } from '../../utils.ts';
import { createSprout, SPROUT_MODE as PLANT_MODE } from '../pipeline/tools/sprout.ts';
import { normalizeDeepgramVoice } from '../pipeline/tts/deepgram.ts';
import { env, MIC_RATE, type ToolSpec } from '../pipeline/types.ts';

const AGENT_URL = 'wss://agent.deepgram.com/v1/agent/converse';
const THINK_PROVIDER = env('DEEPGRAM_AGENT_THINK_PROVIDER') ?? 'anthropic';
const THINK_MODEL = env('DEEPGRAM_AGENT_THINK_MODEL') ?? 'claude-haiku-4-5';
const LISTEN_MODEL = env('DEEPGRAM_STT_MODEL') ?? 'flux-general-en';
const KEEPALIVE_MS = 5000;
const CONNECT_TIMEOUT_MS = 10000;
const BUSY_TIMEOUT_MS = 20000; // a reply that never produced audio shouldn't block events forever
const OPUS_BITRATE = Number(env('PIPELINE_OPUS_BITRATE') ?? '48000');

const END_SESSION_TOOL: ToolSpec = {
    type: 'function',
    function: {
        name: 'end_session',
        description: 'End the voice session when the user says goodbye, bye, or says they need to leave. Say a short goodbye first.',
        parameters: {
            type: 'object',
            properties: { reason: { type: 'string', description: 'Brief reason for ending.' } },
        },
    },
};

// OpenAI tool format -> Deepgram function format (client-side: no endpoint).
const toDeepgramFunction = (t: any) => ({
    name: t.function.name,
    description: t.function.description,
    parameters: t.function.parameters,
});

export const connectToDeepgram = async ({
    ws,
    payload,
    connectionPcmFile,
    firstMessage,
    systemPrompt,
    closeHandler,
}: ProviderArgs) => {
    const { user, supabase } = payload;
    if (!deepgramApiKey) throw new Error('DEEPGRAM_API_KEY is not set');

    const voice = normalizeDeepgramVoice(env('DEEPGRAM_TTS_VOICE') || user.personality?.oai_voice);
    const tag = `[deepgram agent ${THINK_PROVIDER}:${THINK_MODEL} ${voice}]`;
    const opus = createOpusPacketizer((packet) => ws.send(packet), { bitrate: OPUS_BITRATE, application: 'audio' });

    const dg = new WebSocket(AGENT_URL, { headers: { Authorization: `Token ${deepgramApiKey}` } });

    let ready = false;
    let closed = false;
    let createdSent = false;
    let busy = false; // agent is thinking or speaking
    let busySince = 0;
    let sessionEnding = false;
    let lastActivityAt = Date.now();
    let lastUserSpeechAt = 0;
    let pendingEvent: string | null = null;
    const queued: Buffer[] = []; // mic audio before SettingsApplied

    const sendDevice = (msg: string, extra: Record<string, unknown> = {}) => {
        if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'server', msg, ...extra }));
    };
    const sendDg = (msg: Record<string, unknown>) => {
        if (dg.readyState === WebSocket.OPEN) dg.send(JSON.stringify(msg));
    };
    const caption = (who: 'user' | 'agent', text: string) => {
        if (PLANT_MODE) sendDevice(who === 'user' ? 'TRANSCRIPT.USER' : 'TRANSCRIPT.AGENT', { text, final: true });
    };
    const setBusy = (b: boolean) => {
        busy = b;
        busySince = Date.now();
    };

    // ---- tools & proactive events ---------------------------------------------------
    const plant = PLANT_MODE
        ? createSprout({ sendDevice, raiseEvent: (text) => queueEvent(text), ...sproutIO(supabase, user) })
        : null;
    const tools: ToolSpec[] = [...(plant?.tools ?? []), END_SESSION_TOOL];
    const runTool = async (name: string, args: any): Promise<string> => {
        const r = plant?.runTool(name, args);
        if (r !== undefined) return await r;
        if (name === 'end_session') return JSON.stringify({ ok: true });
        return JSON.stringify({ error: `unknown tool ${name}` });
    };

    // Sensor events are spoken as their own turn once the agent is quiet and the person isn't
    // mid-sentence. (The agent can't be cut off mid-reply by an injected message.)
    const queueEvent = (text: string) => {
        pendingEvent = text;
        fireEvent();
    };
    const fireEvent = () => {
        if (!ready || closed || !pendingEvent || busy) return;
        if (Date.now() - lastUserSpeechAt < 1200) return;
        const text = pendingEvent;
        pendingEvent = null;
        setBusy(true);
        sendDg({ type: 'InjectUserMessage', content: text });
    };

    const ensureResponseStarted = () => {
        if (createdSent) return;
        createdSent = true;
        sendDevice('RESPONSE.CREATED', { volume_control: user.device?.volume ?? 100 });
    };

    // ---- Deepgram socket --------------------------------------------------------------
    dg.on('message', async (data: Buffer, isBinary: boolean) => {
        if (isBinary) {
            if (!busy) setBusy(true);
            ensureResponseStarted();
            opus.push(data);
            return;
        }
        let msg: any;
        try {
            msg = JSON.parse(data.toString('utf-8'));
        } catch {
            return;
        }
        switch (msg.type) {
            case 'Welcome':
                sendDg({
                    type: 'Settings',
                    audio: {
                        input: { encoding: 'linear16', sample_rate: MIC_RATE },
                        output: { encoding: 'linear16', sample_rate: SAMPLE_RATE, container: 'none' },
                    },
                    agent: {
                        listen: {
                            provider: {
                                type: 'deepgram',
                                version: 'v2',
                                model: LISTEN_MODEL,
                                eot_threshold: Number(env('DEEPGRAM_EOT_THRESHOLD') ?? '0.7'),
                                eot_timeout_ms: Number(env('DEEPGRAM_EOT_TIMEOUT_MS') ?? '3000'),
                            },
                        },
                        think: {
                            provider: {
                                type: THINK_PROVIDER,
                                model: THINK_MODEL,
                                ...(env('DEEPGRAM_AGENT_TEMPERATURE') ? { temperature: Number(env('DEEPGRAM_AGENT_TEMPERATURE')) } : {}),
                            },
                            prompt: plant ? systemPrompt + plant.prompt : systemPrompt,
                            functions: tools.map(toDeepgramFunction),
                        },
                        speak: {
                            provider: {
                                type: 'deepgram',
                                version: 'v2',
                                model: voice,
                                ...(env('DEEPGRAM_TTS_SPEED') ? { speed: Number(env('DEEPGRAM_TTS_SPEED')) } : {}),
                                ...(env('DEEPGRAM_TTS_EXPRESSIVITY') ? { expressivity: Number(env('DEEPGRAM_TTS_EXPRESSIVITY')) } : {}),
                            },
                        },
                    },
                });
                break;

            case 'SettingsApplied': {
                console.log(`${tag} ready`);
                ready = true;
                for (const b of queued.splice(0)) dg.send(b);
                // The character speaks first: the model composes the greeting from the first-message prompt.
                const note = plant ? await plant.greetingNote() : '';
                setBusy(true);
                sendDg({
                    type: 'InjectUserMessage',
                    content: 'Begin this call now, in character. Follow these first-message instructions; ' +
                        'do not read or describe the instructions aloud:\n' +
                        (firstMessage.trim() || 'Greet the user briefly.') + note,
                });
                break;
            }

            case 'UserStartedSpeaking':
                lastUserSpeechAt = lastActivityAt = Date.now();
                // Barge-in: Deepgram stops the reply; drop what we have buffered for the device.
                if (createdSent) {
                    opus.reset();
                    createdSent = false;
                }
                break;

            case 'ConversationText': {
                const text = typeof msg.content === 'string' ? msg.content.trim() : '';
                if (!text) break;
                lastActivityAt = Date.now();
                if (msg.role === 'user') {
                    // Our own injected greeting / sensor messages are echoed back as user text.
                    if (text.startsWith('Begin this call now') || text.startsWith('[SENSOR]')) break;
                    setBusy(true);
                    caption('user', text);
                    sendDevice('AUDIO.COMMITTED');
                    addConversation(supabase, 'user', text, user).catch(() => {});
                } else if (msg.role === 'assistant') {
                    caption('agent', text);
                    addConversation(supabase, 'assistant', text, user).catch(() => {});
                }
                break;
            }

            case 'FunctionCallRequest':
                for (const f of msg.functions ?? []) {
                    if (f.client_side === false) continue; // Deepgram runs these itself
                    let args: any = {};
                    try {
                        args = f.arguments ? JSON.parse(f.arguments) : {};
                    } catch { /* bad JSON: tool falls back to defaults */ }
                    const content = await runTool(f.name, args);
                    console.log(`${tag} tool ${f.name}(${f.arguments ?? ''}) -> ${content}`);
                    sendDg({ type: 'FunctionCallResponse', id: f.id, name: f.name, content });
                    if (f.name === 'end_session') {
                        sessionEnding = true;
                        // If no goodbye audio follows, end anyway.
                        setTimeout(() => !closed && !createdSent && sendDevice('SESSION.END'), 4000);
                    }
                }
                break;

            case 'AgentAudioDone':
                opus.flush(true);
                if (createdSent) sendDevice('RESPONSE.COMPLETE');
                createdSent = false;
                setBusy(false);
                lastActivityAt = Date.now();
                if (sessionEnding) sendDevice('SESSION.END');
                else fireEvent();
                break;

            case 'InjectionRefused':
                // The agent was busy; a sensor event will fire again on its next trigger.
                console.warn(`${tag} injection refused: ${msg.message ?? ''}`);
                if (!createdSent) setBusy(false);
                break;

            case 'Warning':
                console.warn(`${tag} warning:`, msg);
                break;

            case 'Error':
                console.error(`${tag} error:`, msg);
                opus.reset();
                createdSent = false;
                setBusy(false);
                sendDevice('RESPONSE.ERROR');
                break;
        }
    });

    dg.on('close', (code: number, reason: Buffer) => {
        console.log(`${tag} closed ${code} ${reason?.toString() ?? ''}`);
        ws.close();
    });
    dg.on('error', (error: any) => {
        console.error(`${tag} socket error:`, error);
        sendDevice('RESPONSE.ERROR');
    });

    const keepAlive = setInterval(() => sendDg({ type: 'KeepAlive' }), KEEPALIVE_MS);
    const timer = setInterval(() => {
        if (busy && Date.now() - busySince > BUSY_TIMEOUT_MS) setBusy(false);
        fireEvent();
        if (!busy && !pendingEvent) plant?.tick(Date.now() - lastActivityAt);
    }, 500);

    // ---- device socket ----------------------------------------------------------------
    const clientWs = ws as any; // the device socket is an `ws` socket (event-emitter API)
    clientWs.on('message', async (data: RawData, isBinary: boolean) => {
        if (isBinary) {
            const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
            if (isDev && connectionPcmFile) await connectionPcmFile.write(buffer);
            if (ready) dg.send(buffer);
            else queued.push(buffer);
            return;
        }
        let message: any;
        try {
            message = JSON.parse(Buffer.from(data as any).toString('utf-8'));
        } catch {
            return;
        }
        if (message?.type === 'sensor') {
            plant?.onSensor(message);
            return;
        }
        if (message?.type === 'event') {
            plant?.onEvent(message);
            return;
        }
        if (message?.type !== 'instruction') return;
        // Deepgram owns turn-taking, so end_of_speech from the device is ignored.
        if (message.msg === 'INTERRUPT') {
            opus.reset();
            createdSent = false;
        } else if (message.msg === 'END_SESSION') {
            sendDevice('SESSION.END');
            dg.close(1000, 'session ended by ESP32');
        }
    });

    clientWs.on('error', (error: any) => {
        console.error('ESP32 WebSocket error:', error);
        dg.close();
    });

    clientWs.on('close', async (code: number, reason: string) => {
        console.log(`ESP32 WebSocket closed with code ${code}, reason: ${reason}`);
        closed = true;
        clearInterval(keepAlive);
        clearInterval(timer);
        await closeHandler();
        opus.close();
        dg.close();
        if (isDev && connectionPcmFile) connectionPcmFile.close();
    });

    return new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Deepgram Voice Agent connection timeout')), CONNECT_TIMEOUT_MS);
        dg.on('open', () => {
            clearTimeout(timeout);
            resolve();
        });
        dg.on('error', (error: any) => {
            clearTimeout(timeout);
            reject(error);
        });
    });
};
