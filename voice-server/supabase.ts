// Sprout's Supabase adapter for the voice server.
//
// The voice providers (copied from ElatoAI) expect an `IUser` with a `personality` and a `device`.
// Sprout's schema is simpler: one `devices` row per plant (see supabase/migrations). This file maps
// a device row onto that shape, so the providers work unchanged.
//
// The server uses the service-role key: it is trusted, and RLS keeps everyone else out.
import { createClient, SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

if (!supabaseUrl || !supabaseKey) {
    throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set (see .env.example)');
}

const client = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });

export function getSupabaseClient(): SupabaseClient {
    return client;
}

// One plant. Columns: supabase/migrations/*_sprout_schema.sql
export type SproutDevice = {
    id: string;
    device_key: string;
    plant_name: string;
    owner_name: string;
    family_name: string | null;
    timezone: string;
    language: string;
    provider: ModelProvider;
    stt_provider: string | null;
    llm_provider: string | null;
    llm_model: string | null;
    tts_provider: string | null;
    voice: string | null;
    volume: number;
    character_prompt: string | null;
    first_message_prompt: string | null;
};

// The device sends `Authorization: Bearer <device_key>` (firmware/src/sprout/secrets.h).
export const getUserByDeviceKey = async (deviceKey: string): Promise<IUser> => {
    const { data, error } = await client.from('devices').select('*').eq('device_key', deviceKey).maybeSingle();
    if (error || !data) throw new Error('Unknown device key');
    await client.from('devices').update({ last_seen_at: new Date().toISOString() }).eq('id', data.id);
    return deviceToUser(data as SproutDevice);
};

const deviceToUser = (d: SproutDevice): IUser => ({
    user_id: d.id, // everything is keyed on the device
    avatar_url: '',
    is_premium: false,
    email: '',
    supervisor_name: d.family_name ?? '',
    supervisee_name: d.owner_name,
    supervisee_persona: '',
    supervisee_age: 0,
    personality_id: d.id,
    personality: {
        personality_id: d.id,
        is_doctor: false,
        is_child_voice: false,
        is_story: false,
        key: 'sprout',
        oai_voice: d.voice ?? '',
        provider: d.provider,
        voice_description: '',
        title: d.plant_name,
        subtitle: '',
        short_description: '',
        character_prompt: d.character_prompt ?? '',
        voice_prompt: '',
        creator_id: null,
        pitch_factor: 1,
        first_message_prompt: d.first_message_prompt ?? '',
        stt_provider: d.stt_provider,
        llm_provider: d.llm_provider,
        llm_model: d.llm_model,
        tts_provider: d.tts_provider,
    },
    language: { language_id: '', code: '', name: d.language, flag: '' },
    language_code: '',
    session_time: 0,
    user_info: { user_type: 'user', user_metadata: {} },
    device_id: d.id,
    device: { device_id: d.id, volume: d.volume, is_ota: false, is_reset: false, mac_address: '', user_code: '' },
    // Sprout extras, read by createSystemPrompt
    ...({ sprout: d } as Record<string, unknown>),
} as IUser);

const sproutOf = (user: IUser): SproutDevice => (user as any).sprout;

export const getDeviceInfo = async (_supabase: SupabaseClient, userId: string): Promise<IDevice | null> => {
    const { data } = await client.from('devices').select('id, volume').eq('id', userId).maybeSingle();
    if (!data) return null;
    return { device_id: data.id, volume: data.volume, is_ota: false, is_reset: false, mac_address: '', user_code: '' };
};

// ---- conversations ------------------------------------------------------------------------

export const getChatHistory = async (
    _supabase: SupabaseClient,
    deviceId: string,
    _personalityKey: string | null,
    _isDoctor: boolean,
): Promise<IConversation[]> => {
    const { data, error } = await client
        .from('conversations')
        .select('*')
        .eq('device_id', deviceId)
        .order('created_at', { ascending: false })
        .limit(20);
    if (error || !data) return [];
    return data.reverse().map((r: any) => ({
        conversation_id: String(r.id),
        role: r.role,
        content: r.content,
        user_id: r.device_id,
        is_sensitive: false,
        personality_key: 'sprout',
        created_at: r.created_at,
    }));
};

export const addConversation = async (
    _supabase: SupabaseClient,
    speaker: 'user' | 'assistant',
    content: string,
    user: IUser,
): Promise<void> => {
    if (!content?.trim()) return;
    const { error } = await client.from('conversations').insert({ device_id: user.user_id, role: speaker, content });
    if (error) throw new Error(`Failed to add conversation: ${error.message}`);
};

// ---- events (the family page timeline) -------------------------------------------------------

export const logEvent = async (deviceId: string, kind: string, detail: Record<string, unknown> = {}) => {
    const { error } = await client.from('events').insert({ device_id: deviceId, kind, detail });
    if (error) throw new Error(`Failed to log event: ${error.message}`);
};

const startOfToday = (timezone: string) => {
    // Midnight in the plant's timezone, as an ISO instant.
    const now = new Date();
    const local = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
    const offset = now.getTime() - local.getTime();
    local.setHours(0, 0, 0, 0);
    return new Date(local.getTime() + offset).toISOString();
};

// Spread into createSprout(...): what the Sprout tools need from the database.
export const sproutIO = (_supabase: SupabaseClient, user: IUser) => ({
    timezone: sproutOf(user)?.timezone ?? 'UTC',
    logEvent: (kind: string, detail?: Record<string, unknown>) => logEvent(user.user_id, kind, detail),
    todaysEvents: async () => {
        const tz = sproutOf(user)?.timezone ?? 'UTC';
        const { data } = await client
            .from('events')
            .select('kind, created_at, detail')
            .eq('device_id', user.user_id)
            .gte('created_at', startOfToday(tz))
            .order('created_at');
        return data ?? [];
    },
});

// ---- prompts ---------------------------------------------------------------------------------

export const createFirstMessage = (payload: IPayload): string => {
    const custom = payload.user.personality?.first_message_prompt;
    return custom
        ? `Always start the conversation following these instructions: ${custom}`
        : `Greet ${payload.user.supervisee_name} warmly and briefly, by name, like an old friend.`;
};

export const createSystemPrompt = (chatHistory: IConversation[], payload: IPayload): string => {
    const { user } = payload;
    const d = sproutOf(user);
    const tz = d?.timezone ?? 'UTC';
    const now = new Date().toLocaleString('en-GB', {
        timeZone: tz,
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit',
        day: 'numeric',
        month: 'long',
    });
    const history = chatHistory
        .map((c) => `${c.role} [${new Date(c.created_at).toLocaleString('en-GB', { timeZone: tz })}]: ${c.content}`)
        .join('\n');

    return `
You live with ${user.supervisee_name}${d?.family_name ? `. Their family member ${d.family_name} reads your updates` : ''}.
Your name is ${d?.plant_name ?? 'Sprout'}.
${user.personality?.character_prompt ?? ''}

Speak ${user.language.name}, but switch if they ask.
It is ${now} where you are.

Recent conversations (oldest first), so you can follow up on things they told you:
${history || '(none yet)'}
`;
};
