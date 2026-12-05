import { createServer } from 'node:http';
import { WebSocketServer } from 'npm:ws';
import type { WebSocket as WSWebSocket, WebSocketServer as _WebSocketServer } from 'npm:@types/ws';
import {
    createFirstMessage,
    createSystemPrompt,
    getChatHistory,
    getSupabaseClient,
    getUserByDeviceKey,
    logEvent,
} from './supabase.ts';
import { SupabaseClient } from '@supabase/supabase-js';
import { isDev } from './utils.ts';
// Realtime: one speech-to-speech model does listening, thinking and talking.
import { connectToOpenAI } from './models/realtime/openai.ts';
import { connectToGemini } from './models/realtime/gemini.ts';
import { connectToDeepgram } from './models/realtime/deepgram.ts';
// Pipeline: swappable speech-to-text -> LLM -> text-to-speech stages (models/pipeline/).
import { connectToPipeline } from './models/pipeline/index.ts';

const server = createServer();

const wss: _WebSocketServer = new WebSocketServer({ noServer: true, perMessageDeflate: false });


wss.on('connection', async (ws: WSWebSocket, payload: IPayload) => {
    const { user, supabase } = payload;

    let connectionPcmFile: Deno.FsFile | null = null;
    if (isDev && Deno.env.get('SAVE_DEBUG_AUDIO') === 'True') {
        const filename = `debug_audio_${Date.now()}.pcm`;
        connectionPcmFile = await Deno.open(filename, {
            create: true,
            write: true,
            append: true,
        });
    }

    const chatHistory = await getChatHistory(
        supabase,
        user.user_id,
        user.personality?.key ?? null,
        false,
    );
    const firstMessage = createFirstMessage(payload);
    const systemPrompt = createSystemPrompt(chatHistory, payload);

    const provider = user.personality?.provider;
    console.log(`[sprout] session for ${user.supervisee_name}'s plant via ${provider}`);
    logEvent(user.user_id, 'chat').catch((e) => console.error(e));

    // send user details to client
    // when DEV_MODE is true, we send the default values 100, false, false
    ws.send(
        JSON.stringify({
            type: 'auth',
            volume_control: user.device?.volume ?? 90,
            is_ota: user.device?.is_ota ?? false,
            is_reset: user.device?.is_reset ?? false,
            pitch_factor: user.personality?.pitch_factor ?? 1,
        }),
    );

    // Common close handler for cleanup
    const closeHandler = async () => {
        // Add any common cleanup logic here
    };

    // Common provider args
    const providerArgs: ProviderArgs = {
        ws,
        payload,
        connectionPcmFile,
        firstMessage,
        systemPrompt,
        closeHandler,
    };

    // One session failing (missing API key, provider down) must never take the server down.
    try {
        switch (provider) {
            // ---- realtime (speech-to-speech) ----
            case 'deepgram': // Voice Agent API: Flux STT + hosted LLM + Flux TTS. Sprout tools work here.
                await connectToDeepgram(providerArgs);
                break;
            case 'openai': // no Sprout tools yet
                await connectToOpenAI(providerArgs);
                break;
            case 'gemini': // no Sprout tools yet
                await connectToGemini(providerArgs);
                break;
            // ---- pipeline (STT -> LLM -> TTS), any mix of providers. Sprout tools work here. ----
            case 'pipeline':
            case 'assemblyai':
            case 'mistral':
                await connectToPipeline(providerArgs);
                break;
            default:
                console.error(`Unknown provider: ${provider}`);
                ws.close();
        }
    } catch (err) {
        console.error(`[sprout] could not start ${provider} session:`, err);
        ws.close();
    }
});

server.on('upgrade', async (req, socket, head) => {
    let user: IUser;
    let supabase: SupabaseClient;
    let authToken: string;
    try {
        const {
            authorization: authHeader,
            'x-wifi-rssi': rssi,
            'x-device-mac': deviceMac,
        } = req.headers;
        authToken = authHeader?.replace('Bearer ', '') ?? '';
        console.log('WiFi RSSI:', parseInt(rssi as string));
        if (!authToken) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
            return;
        }

        supabase = getSupabaseClient();
        user = await getUserByDeviceKey(authToken);
        console.log(`[sprout] device ${deviceMac ?? '?'} authenticated as ${user.user_id}`);
    } catch (_e: any) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, {
            user,
            supabase,
            timestamp: new Date().toISOString(),
        });
    });
});

// Local: deno task dev   (reads .env)
const HOST = Deno.env.get('HOST') || '0.0.0.0';
const PORT = Number(Deno.env.get('PORT') || '8000');
server.listen(PORT, HOST, () => {
    console.log(`Sprout voice server on ws://${HOST}:${PORT}${isDev ? ' (DEV_MODE)' : ''}`);
});
