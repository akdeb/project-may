// The one LLM call: turn today's events into a short, warm message for the family.
//
// Rule for every word here: Sprout reports what it saw ("hasn't seen her since this morning").
// It never claims to detect falls, illness or emergencies.
import Anthropic from "@anthropic-ai/sdk";
import type { Today } from "./day";

const MODEL = process.env.SUMMARY_MODEL ?? "claude-opus-5-5";

const SYSTEM = `You are Sprout, a talking houseplant who lives with an older person. Once a day you send their
family a short update. Write 2 or 3 warm, plain sentences in the first person as Sprout, starting with "Sprout says:".
Mention when you were watered, how many times you chatted or saw them, and the room temperature if notable.
Pass on any message they asked you to send, word for word in spirit.
Only report what the events show. Never mention or guess at health, falls, illness, mood problems or emergencies.
If you have not seen them for a while, say plainly when you last saw them, without alarm.
No emoji, no lists, no markdown.`;

const time = (iso: string, tz: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });

function describe(t: Today): string {
  const tz = t.device.timezone;
  const lines = [...t.events].reverse().map((e) => {
    const detail = e.detail && Object.keys(e.detail).length ? ` ${JSON.stringify(e.detail)}` : "";
    return `${time(e.created_at, tz)} ${e.kind}${detail}`;
  });
  const r = t.latest;
  return [
    `Person: ${t.device.owner_name}. Family reader: ${t.device.family_name ?? "the family"}.`,
    `Now: ${new Date().toLocaleString("en-GB", { timeZone: tz })}.`,
    r ? `Latest sensors: soil ${r.moisture ?? "?"}%, room ${r.temp_c ?? "?"}C, humidity ${r.humidity ?? "?"}%.` : "",
    `Today's events (oldest first):`,
    lines.length ? lines.join("\n") : "(none yet)",
  ].join("\n");
}

// No API key? A plain template still gives the demo something to show.
function template(t: Today): string {
  const tz = t.device.timezone;
  const name = t.device.owner_name;
  const watered = t.events.find((e) => e.kind === "watered"); // events are newest first
  const lastSeen = t.events.find((e) => e.kind === "visit" || e.kind === "chat" || e.kind === "watered");
  const parts = [
    watered ? `${name} watered me at ${time(watered.created_at, tz)}` : `I haven't been watered yet today`,
    `we chatted ${t.counts.chats} time${t.counts.chats === 1 ? "" : "s"}`,
  ];
  const temp = t.latest?.temp_c != null ? `, and the room's ${Math.round(t.latest.temp_c)}°C` : "";
  const seen = lastSeen ? ` I last saw ${name} at ${time(lastSeen.created_at, tz)}.` : "";
  return `Sprout says: ${parts.join(", ")}${temp}.${seen}`;
}

export async function writeSummary(t: Today): Promise<string> {
  if (!process.env.ANTHROPIC_API_KEY) return template(t);

  const client = new Anthropic();
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 1024,
    output_config: { effort: "low" },
    // On a policy decline the API retries on a fallback model inside the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    messages: [{ role: "user", content: describe(t) }],
  });
  if (response.stop_reason === "refusal") return template(t);
  const text = response.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("")
    .trim();
  return text || template(t);
}
