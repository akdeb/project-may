// Telegram bot webhook: family members message Gran through Sprout.
//
//   "/start <access_token>"  links this Telegram chat to that family_members row (telegram_chat_id)
//   any other text            becomes a note (public.notes) that Sprout reads aloud at Gran's next chat
//
// Deployed with --no-verify-jwt (Telegram can't send a Supabase JWT). Instead, every request must carry
// X-Telegram-Bot-Api-Secret-Token = TELEGRAM_WEBHOOK_SECRET, which Telegram sends because setWebhook was given it.
//
// Secrets (supabase secrets set ...): TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to Edge Functions automatically.

const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const WEBHOOK_SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "";
const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const MAX_NOTE = 280; // notes.body limit, in characters (code points), same as the database check
const START = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/i;
const TOKEN = /^[0-9a-f]{32}$/;

type Member = {
  id: string;
  device_id: string;
  name: string;
  device: { owner_name: string; profile: { preferred_name: string | null } | null } | null;
};
const MEMBER_SELECT = "id,device_id,name,device:devices(owner_name,profile:profiles(preferred_name))";

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function db(path: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...init.headers,
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`db ${init.method ?? "GET"} ${path.split("?")[0]}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

async function findMember(filter: string): Promise<Member | null> {
  const rows = (await db(`family_members?select=${MEMBER_SELECT}&${filter}&limit=1`)) as Member[];
  return rows[0] ?? null;
}

function granName(m: Member): string {
  return m.device?.profile?.preferred_name || m.device?.owner_name || "Gran";
}

async function reply(chatId: number, text: string): Promise<void> {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
  if (!res.ok) console.error("sendMessage failed", res.status, await res.text());
}

const HOW_TO =
  "Hi! To send messages to Gran through Sprout, send /start followed by your family code, e.g. /start 1a2b3c…";

async function handle(update: Record<string, any>): Promise<void> {
  const msg = update.message;
  if (!msg?.chat || msg.chat.type !== "private") return; // only one-to-one chats; ignore groups, channels, edits
  const chatId: number = msg.chat.id;
  const text: string = (msg.text ?? "").trim();

  const start = text.match(START);
  if (start) {
    const code = (start[1] ?? "").toLowerCase();
    if (!code) return reply(chatId, HOW_TO);
    const member = TOKEN.test(code) ? await findMember(`access_token=eq.${code}`) : null;
    if (!member)
      return reply(chatId, "That family code didn't work. Check it and try /start <your family code> again.");
    // One chat, one family member: free this chat from any other row, then link it here.
    await db(`family_members?telegram_chat_id=eq.${chatId}&id=neq.${member.id}`, {
      method: "PATCH",
      body: JSON.stringify({ telegram_chat_id: null }),
    });
    await db(`family_members?id=eq.${member.id}`, {
      method: "PATCH",
      body: JSON.stringify({ telegram_chat_id: chatId }),
    });
    return reply(chatId, `Linked! Messages you send here will be read to ${granName(member)} by Sprout.`);
  }

  const member = await findMember(`telegram_chat_id=eq.${chatId}`);
  if (!member)
    return reply(chatId, "Send /start <your family code> first, then your messages will reach Gran through Sprout.");

  if (!text) return reply(chatId, "Sprout can only read out text messages for now.");
  if (text.startsWith("/")) return reply(chatId, `Just type a message and Sprout will read it to ${granName(member)}.`);

  const body = Array.from(text).slice(0, MAX_NOTE).join("").trim(); // code points, so an emoji is never cut in half
  await db("notes", {
    method: "POST",
    body: JSON.stringify({ device_id: member.device_id, family_member_id: member.id, body }),
  });
  return reply(chatId, `Sprout will read this to ${granName(member)} at the next chat 🌱`);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (!sameSecret(req.headers.get("x-telegram-bot-api-secret-token") ?? "", WEBHOOK_SECRET)) {
    return new Response("unauthorized", { status: 401 });
  }
  if (!BOT_TOKEN || !SUPABASE_URL || !SERVICE_KEY) {
    console.error("missing TELEGRAM_BOT_TOKEN / SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
    return new Response("not configured", { status: 500 });
  }
  let update: Record<string, any>;
  try {
    update = await req.json();
  } catch {
    return new Response("bad request", { status: 400 });
  }
  try {
    await handle(update);
  } catch (err) {
    // Log and still answer 200: a non-200 makes Telegram retry the same update, which could duplicate a note.
    console.error("telegram-webhook", update?.update_id, err);
    const chatId = update?.message?.chat?.id;
    if (chatId && update.message.chat.type === "private") {
      await reply(chatId, "Sorry, Sprout couldn't take that message just now. Please try again in a minute.").catch(
        () => {},
      );
    }
  }
  return new Response("ok");
});
