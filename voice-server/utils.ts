import { Buffer } from "node:buffer";
import { Encoder } from "@evan/opus";

export const defaultVolume = 50;

export const defaultGeminiVoice = "Sadachbia";
export const defaultOpenAIVoice = "ash";
export const defaultGrokVoice = "ara";
export const defaultBosonVoice = "chloe";
export const defaultAssemblyAIVoice = "aai-kyla"; // streaming TTS default voice
export const defaultDeepgramVoice = "flux-hannah-en"; // Flux TTS default voice
export const defaultGradiumVoice = "Bla6SbVMczYnOhfK"; // Gradium TTS default voice (Marlowe, en-US)

// Define your audio parameters
export const SAMPLE_RATE = 24000; // For example, 24000 Hz
const CHANNELS = 1; // Mono (set to 2 if you have stereo)
const FRAME_DURATION = 120; // Frame length in ms
const BYTES_PER_SAMPLE = 2; // 16-bit PCM: 2 bytes per sample
const FRAME_SIZE = (SAMPLE_RATE * FRAME_DURATION / 1000) * CHANNELS *
    BYTES_PER_SAMPLE; // 960 bytes for 24000 Hz mono 16-bit

// Defaults are tuned for low bandwidth (24 kbps "voip"). Providers whose TTS is clean
// studio audio can ask for more: "audio" mode at 48 kbps is near transparent for speech.
export type OpusQuality = { bitrate?: number; application?: "voip" | "audio" };

export function createOpusEncoder(quality: OpusQuality = {}) {
    const enc = new Encoder({
        channels: CHANNELS,
        sample_rate: SAMPLE_RATE,
        application: quality.application ?? "voip",
    });

    enc.expert_frame_duration = FRAME_DURATION;
    enc.bitrate = quality.bitrate ?? 24000;
    return enc;
}

export function createOpusPacketizer(
    sendPacket: (packet: Uint8Array) => void,
    quality: OpusQuality = {},
) {
    const enc = createOpusEncoder(quality);
    let pending = Buffer.alloc(0);
    let closed = false;

    const push = (pcm: Uint8Array) => {
        if (closed) return;
        if (!pcm || pcm.length === 0) return;

        pending = Buffer.concat([pending, Buffer.from(pcm)]);

        while (pending.length >= FRAME_SIZE) {
            const frame = pending.subarray(0, FRAME_SIZE);
            pending = pending.subarray(FRAME_SIZE);
            try {
                const packet = enc.encode(frame);
                sendPacket(packet);
            } catch (err) {
                console.error("Opus encode failed:", err);
            }
        }
    };

    const flush = (padFinalFrame = false) => {
        if (closed) return;
        if (pending.length === 0) return;

        if (!padFinalFrame) {
            pending = Buffer.alloc(0);
            return;
        }

        const padded = Buffer.alloc(FRAME_SIZE);
        pending.copy(padded, 0, 0, pending.length);
        pending = Buffer.alloc(0);

        try {
            const packet = enc.encode(padded);
            sendPacket(packet);
        } catch (err) {
            console.error("Opus encode failed:", err);
        }
    };

    const reset = () => {
        pending = Buffer.alloc(0);
    };

    const close = () => {
        closed = true;
        pending = Buffer.alloc(0);
    };

    const bufferedBytes = () => pending.length;

    return { push, flush, reset, close, bufferedBytes };
}

// Legacy encoder for backwards compatibility during migration
const encoder = new Encoder({
    channels: CHANNELS,
    sample_rate: SAMPLE_RATE,
    application: "voip",
});

encoder.expert_frame_duration = FRAME_DURATION;
encoder.bitrate = 24000;

export const openaiApiKey = Deno.env.get("OPENAI_API_KEY");
export const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
export const elevenLabsApiKey = Deno.env.get("ELEVENLABS_API_KEY");
export const humeApiKey = Deno.env.get('HUME_API_KEY');
export const xaiApiKey = Deno.env.get('XAI_API_KEY');
export const bosonApiKey = Deno.env.get('BOSON_API_KEY');
export const mistralApiKey = Deno.env.get('MISTRAL_API_KEY');
export const assemblyaiApiKey = Deno.env.get('ASSEMBLYAI_API_KEY');
export const deepgramApiKey = Deno.env.get('DEEPGRAM_API_KEY');
export const gradiumApiKey = Deno.env.get('GRADIUM_API_KEY');
// Gradium WebSocket base. GRADIUM_REGION=eu|us pins data residency; unset uses the global host.
// GRADIUM_WS_BASE replaces the whole base (a self-hosted deployment, or a local mock).
const gradiumRegion = (Deno.env.get('GRADIUM_REGION') ?? '').toLowerCase();
export const gradiumWsBase = Deno.env.get('GRADIUM_WS_BASE') ||
    `wss://${gradiumRegion === 'eu' || gradiumRegion === 'us' ? `${gradiumRegion}.` : ''}api.gradium.ai/api`;
// AssemblyAI pipeline (Streaming STT + LLM Gateway + TTS). The LLM is per character
// (personalities.llm_model); ASSEMBLYAI_LLM_MODEL is the fallback.
export const assemblyaiSttModel = Deno.env.get('ASSEMBLYAI_STT_MODEL') ?? 'assemblyai-stt-3-7-realtime-agent';
export const assemblyaiLlmModel = Deno.env.get('ASSEMBLYAI_LLM_MODEL') ?? 'claude-haiku-4-5-20251001';

export { encoder, FRAME_SIZE };

export const isDev = Deno.env.get("DEV_MODE") === "True";

export function boostLimitPCM16LEInPlace(
    pcmBytes: Uint8Array,      // Buffer is fine (subclass of Uint8Array)
    gainDb = 6.0,
    ceiling = 0.89,            // ≈ −1 dBFS
): void {
    const dv = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);
    const g = Math.pow(10, gainDb / 20);

    // Pass 1: measure post-gain peak
    let peak = 0;
    for (let i = 0; i < dv.byteLength; i += 2) {
        const s = dv.getInt16(i, true) / 32768; // 16-bit LE → [-1,1]
        const y = s * g;
        const a = Math.abs(y);
        if (a > peak) peak = a;
    }
    const scale = peak > ceiling && peak > 0 ? (ceiling / peak) : 1;

    // Pass 2: apply gain + scale + gentle soft-clip
    for (let i = 0; i < dv.byteLength; i += 2) {
        let y = (dv.getInt16(i, true) / 32768) * g * scale;
        // cubic soft-clip (tanh-ish) for nicer peaks
        const y2 = y * y;
        y = 0.5 * y * (3 - y2);
        if (y > 0.999) y = 0.999;
        if (y < -0.999) y = -0.999;
        dv.setInt16(i, (y * 32767) | 0, true);
    }
}


// Function to downsample PCM audio from 48kHz to 24kHz
export function downsamplePcm(pcmBuffer: Buffer, fromRate: number, toRate: number): Buffer {
    if (fromRate === toRate) {
        return pcmBuffer;
    }

    const ratio = fromRate / toRate;
    const inputSamples = pcmBuffer.length / 2; // 16-bit = 2 bytes per sample
    const outputSamples = Math.floor(inputSamples / ratio);
    const outputBuffer = Buffer.alloc(outputSamples * 2);

    for (let i = 0; i < outputSamples; i++) {
        const sourceIndex = Math.floor(i * ratio) * 2;
        const sample = pcmBuffer.readInt16LE(sourceIndex);
        outputBuffer.writeInt16LE(sample, i * 2);
    }

    return outputBuffer;
}


// Function to extract PCM data from WAV file
export function extractPcmFromWav(wavBuffer: Buffer): Buffer | null {
    try {
        // Check minimum WAV header size
        if (wavBuffer.length < 44) {
            console.error('WAV file too small');
            return null;
        }

        // Verify RIFF header
        const riffHeader = wavBuffer.subarray(0, 4).toString('ascii');
        if (riffHeader !== 'RIFF') {
            console.error('Not a RIFF file');
            return null;
        }

        // Verify WAVE format
        const waveHeader = wavBuffer.subarray(8, 12).toString('ascii');
        if (waveHeader !== 'WAVE') {
            console.error('Not a WAVE file');
            return null;
        }

        // Find the data chunk
        let offset = 12;
        while (offset < wavBuffer.length - 8) {
            const chunkId = wavBuffer.subarray(offset, offset + 4).toString('ascii');
            const chunkSize = wavBuffer.readUInt32LE(offset + 4);

            if (chunkId === 'data') {
                // Found data chunk, extract PCM data
                const pcmData = wavBuffer.subarray(offset + 8, offset + 8 + chunkSize);
                return pcmData;
            }

            // Move to next chunk
            offset += 8 + chunkSize;
        }

        console.error('No data chunk found in WAV file');
        return null;
    } catch (error) {
        console.error('Error extracting PCM from WAV:', error);
        return null;
    }
}
