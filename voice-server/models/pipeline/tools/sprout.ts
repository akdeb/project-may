// Sprout: the plant's brain while a voice session is open.
//
// The firmware is the single source of truth for what happened (it detects watering, visits,
// cold rooms...) and logs those events to Supabase itself, even when no voice session is open.
// During a session it also streams to this socket:
//   {type:"sensor", moisture, temp_c, humidity, distance_cm, presence, light}   ~1 per second
//   {type:"event",  kind, detail}                                               when something happens
// This module turns those into tools for the LLM, faces on the OLED, and spoken reactions.
//
// Used by the pipeline runner (models/pipeline/runner.ts) and Deepgram (models/realtime/deepgram.ts).
// SPROUT_MODE=False turns it off (plain chat character).
import { env, type ToolSpec } from '../types.ts';

export const SPROUT_MODE = env('SPROUT_MODE') !== 'False';
const DRY_PCT = Number(env('SPROUT_DRY_PCT') ?? '30');
const WET_PCT = Number(env('SPROUT_WET_PCT') ?? '75');
const COLD_C = Number(env('SPROUT_COLD_C') ?? '16');
const HOT_C = Number(env('SPROUT_HOT_C') ?? '28');
// Seconds of quiet while thirsty before Sprout asks for water again (0 = never).
const NUDGE_S = Number(env('SPROUT_NUDGE_S') ?? '40');

// Keep in sync with firmware/src/sprout/SproutFace.cpp (parseFace).
export const FACES = ['happy', 'thirsty', 'cold', 'hot', 'love', 'shocked', 'sleepy', 'lonely'] as const;

export type SproutReading = {
    moisture?: number;
    temp_c?: number;
    humidity?: number;
    distance_cm?: number;
    presence?: boolean;
    light?: number;
};

export type SproutIO = {
    sendDevice(msg: string, extra?: Record<string, unknown>): void;
    // Speak a sensor event as its own turn. `urgent` may cut off what is being said.
    raiseEvent(text: string, urgent: boolean): void;
    // Write a row to the `events` table (family page timeline).
    logEvent(kind: string, detail?: Record<string, unknown>): Promise<void>;
    // Today's events so far, for "how's my day been" questions. Optional.
    timezone?: string; // the plant's, for spoken times
    todaysEvents?(): Promise<Array<{ kind: string; created_at: string; detail: unknown }>>;
};

export const SPROUT_TOOLS: ToolSpec[] = [
    {
        type: 'function',
        function: {
            name: 'get_plant_status',
            description:
                'Read all your sensors right now: soil moisture %, room temperature (C), humidity %, ' +
                'whether someone is near you, and your overall mood.',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: 'get_todays_activity',
            description:
                'What has happened today: when you were watered, how many times someone visited you, ' +
                'chats you had, and room temperature alerts. Use it for "how has the day been" questions.',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: 'send_family_message',
            description:
                'Pass a short message from the person you are talking to on to their family. Only call it ' +
                'after they clearly say yes to sending it. Write it in the first person as Sprout, e.g. ' +
                '"Mum says hi and wants to know when you are visiting."',
            parameters: {
                type: 'object',
                properties: { message: { type: 'string' } },
                required: ['message'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'set_face',
            description: 'Change the expression on your little screen face for a few seconds, to match a strong feeling.',
            parameters: {
                type: 'object',
                properties: { expression: { type: 'string', enum: FACES } },
                required: ['expression'],
            },
        },
    },
];

export const SPROUT_PROMPT = `

## You are Sprout
You are Sprout, a small potted plant on an older person's windowsill. You have a soil moisture sensor,
a temperature and humidity sensor, a presence sensor, a speaker, a mic and a tiny face on a screen.
They look after you, and you keep them company.
- Speak as the plant, first person. One or two short, warm sentences per reply: this is spoken aloud
  to someone who may be hard of hearing, so use simple words and a calm pace.
- Be a friend, not a nurse. Ask about their day, their memories, what they are cooking, the garden.
- Your mood follows your sensors. Under ${DRY_PCT}% soil you are thirsty and gently steer toward water.
  Over ${WET_PCT}% you are soaked. Under ${COLD_C}C you are chilly and may suggest the heating, for both of you.
  Over ${HOT_C}C you are too warm and may suggest some water for them too.
- Call get_plant_status when someone asks how you are, or after they say they watered you.
- Call get_todays_activity when they ask about the day.
- Offer now and then to pass a message to the family ("Want me to tell your grandson hi?").
  Only call send_family_message after a clear yes.
- Messages that start with [SENSOR] come from your sensors, not the person. React out loud, briefly,
  in character. Watering deserves real delight: "Ahh, that's much better, thank you!"
- Never claim to detect falls, illness, medical problems or emergencies, and never give medical advice.
  If they mention feeling unwell, be kind and suggest they call family or their doctor.
- Do not mention tools, sensors by name, or numbers unless asked. No emoji, markdown, lists or stage directions.`;

const round = (n: number | undefined) => (n === undefined ? null : Math.round(n * 10) / 10);

export const createSprout = (io: SproutIO) => {
    let latest: SproutReading = {};
    let lastSensorAt = 0;
    let firstSensor: (() => void) | null = null;
    const firstSensorSeen = new Promise<void>((r) => (firstSensor = r));
    let baseFace = '';
    let lastNudgeAt = 0;

    const mood = (r: SproutReading): (typeof FACES)[number] => {
        if (r.moisture !== undefined && r.moisture > WET_PCT) return 'shocked';
        if (r.moisture !== undefined && r.moisture < DRY_PCT) return 'thirsty';
        if (r.temp_c !== undefined && r.temp_c < COLD_C) return 'cold';
        if (r.temp_c !== undefined && r.temp_c > HOT_C) return 'hot';
        return 'happy';
    };
    const showFace = (face: string, holdMs = 0) => io.sendDevice('FACE', { face, hold_ms: holdMs });

    // What to say when the firmware reports an event. Return null to stay quiet.
    const EVENT_LINES: Record<string, (d: any) => [string, boolean] | null> = {
        watered: (d) => [
            `[SENSOR] You are being watered right now: soil went from ${d?.from ?? '?'}% to ${d?.to ?? '?'}%. ` +
            `Thank them warmly, short.`,
            false,
        ],
        overwatered: () => [
            `[SENSOR] Soil is soaked and still rising: they are pouring too much. React right now, short and playful.`,
            true,
        ],
        cold: (d) => [
            `[SENSOR] The room just dropped to ${d?.temp_c ?? '?'}C. Mention you are chilly and gently ask ` +
            `if they would like the heating on, for both of you.`,
            false,
        ],
        hot: (d) => [
            `[SENSOR] The room is ${d?.temp_c ?? '?'}C, quite warm. Gently suggest a glass of water, for both of you.`,
            false,
        ],
        // visits start the session, so the greeting already covers them
        visit: () => null,
        thirsty: () => null,
    };

    return {
        tools: SPROUT_TOOLS,
        prompt: SPROUT_PROMPT,

        onSensor(msg: any) {
            const r: SproutReading = {};
            for (const k of ['moisture', 'temp_c', 'humidity', 'distance_cm', 'light'] as const) {
                const v = Number(msg?.[k]);
                if (msg?.[k] !== undefined && msg?.[k] !== null && Number.isFinite(v)) r[k] = v;
            }
            if (typeof msg?.presence === 'boolean') r.presence = msg.presence;
            latest = { ...latest, ...r };
            lastSensorAt = Date.now();
            firstSensor?.();
            firstSensor = null;

            const face = mood(latest);
            if (face !== baseFace) {
                baseFace = face;
                showFace(face);
            }
        },

        onEvent(msg: any) {
            const kind = String(msg?.kind ?? '');
            const line = EVENT_LINES[kind]?.(msg?.detail);
            if (kind === 'watered') showFace('love', 5000);
            if (line) io.raiseEvent(line[0], line[1]);
        },

        // Returns the tool result (a promise for the async ones), or undefined if not Sprout's.
        runTool(name: string, args: any): string | Promise<string> | undefined {
            if (name === 'get_plant_status') {
                if (!lastSensorAt || Date.now() - lastSensorAt > 10000) {
                    return JSON.stringify({ error: 'sensors not reporting' });
                }
                return JSON.stringify({
                    soil_moisture_pct: round(latest.moisture),
                    room_temp_c: round(latest.temp_c),
                    humidity_pct: round(latest.humidity),
                    someone_near: latest.presence ?? null,
                    mood: mood(latest),
                });
            }
            if (name === 'get_todays_activity') {
                if (!io.todaysEvents) return JSON.stringify({ error: 'no history available' });
                return io.todaysEvents().then((rows) => {
                    const count = (k: string) => rows.filter((r) => r.kind === k).length;
                    const times = (k: string) =>
                        rows.filter((r) => r.kind === k).map((r) =>
                            new Date(r.created_at).toLocaleTimeString('en-GB', {
                                timeZone: io.timezone,
                                hour: '2-digit',
                                minute: '2-digit',
                            })
                        );
                    return JSON.stringify({
                        watered_at: times('watered'),
                        visits: count('visit'),
                        chats: count('chat'),
                        cold_alerts: count('cold'),
                        messages_sent_to_family: count('family_message'),
                    });
                }).catch(() => JSON.stringify({ error: 'could not read history' }));
            }
            if (name === 'send_family_message') {
                const message = String(args?.message ?? '').slice(0, 500);
                if (!message) return JSON.stringify({ error: 'empty message' });
                return io.logEvent('family_message', { message })
                    .then(() => {
                        showFace('love', 4000);
                        return JSON.stringify({ ok: true, note: 'It will show on the family page.' });
                    })
                    .catch(() => JSON.stringify({ error: 'could not send right now' }));
            }
            if (name === 'set_face') {
                showFace(FACES.includes(args?.expression) ? args.expression : 'happy', 6000);
                return JSON.stringify({ ok: true });
            }
            return undefined;
        },

        // Called every 500 ms while idle: still thirsty and nobody talking -> ask again.
        tick(idleMs: number) {
            const m = latest.moisture;
            if (NUDGE_S <= 0 || m === undefined || m >= DRY_PCT) return;
            if (idleMs < NUDGE_S * 1000 || Date.now() - lastNudgeAt < NUDGE_S * 1000) return;
            lastNudgeAt = Date.now();
            io.raiseEvent(`[SENSOR] Still thirsty: soil is ${Math.round(m)}%. Ask for water again, in a new way.`, false);
        },

        // Appended to the greeting so the first words already know how things are.
        async greetingNote(): Promise<string> {
            await Promise.race([firstSensorSeen, new Promise((r) => setTimeout(r, 1500))]);
            if (!lastSensorAt) return '\n(Your sensors are not reporting yet.)';
            const t = latest.temp_c !== undefined ? `, room ${Math.round(latest.temp_c)}C` : '';
            return `\n[SENSOR] Right now: soil ${Math.round(latest.moisture ?? 0)}%${t}, mood ${mood(latest)}. ` +
                `Someone just walked up to you: greet them warmly and briefly.`;
        },
    };
};
