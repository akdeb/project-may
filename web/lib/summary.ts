import { getVercelOidcToken } from "@vercel/oidc";
import type { Reading } from "./supabase";
import type { Today } from "./day";

const guidance = "You are Sprout writing a postcard to family abroad. Start with Sprout says: and write two short, warm sentences. Relate fresh temperature, humidity and soil measurements to a tentative plant-care suggestion. A single reading cannot show a trend. Never diagnose a plant or person or make claims about human health or safety. Interpret old readings only in the past tense and ask for a fresh one. Missing values mean unknown. Never invent conversation content or plant species. If there are few clues, invite a hello.";

async function callClaude(facts: string, key: string, gateway: boolean, instruction: string): Promise<string | undefined> {
  const endpoint = gateway ? "https://ai-gateway.vercel.sh/v1/chat/completions" : "https://api.anthropic.com/v1/messages";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (gateway) headers.Authorization = `Bearer ${key}`;
  else {
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
  }
  const user = {role: "user", content: facts};
  const request = gateway
    ? {model: "anthropic/claude-haiku-4.5", messages: [{role: "system", content: instruction}, user]}
    : {model: process.env.ANTHROPIC_MODEL || "claude-haiku-4-5-20251001", system: instruction, messages: [user]};
  try {
    const response = await fetch(endpoint, {method:"POST", headers, cache:"no-store", signal:AbortSignal.timeout(14000),
      body:JSON.stringify({...request, max_tokens:180})});
    if (!response.ok) {
      console.warn("Sprout postcard provider", gateway ? "gateway" : "direct", response.status);
      return;
    }
    const data = await response.json();
    const text = gateway ? data.choices?.[0]?.message?.content : data.content?.find((p:{type:string}) => p.type === "text")?.text;
    return typeof text === "string" ? text.trim() : undefined;
  } catch {
    console.warn("Sprout postcard provider unavailable", gateway ? "gateway" : "direct");
  }
}

export async function writeSummary(day: Today) {
  const r = day.latest;
  const facts = JSON.stringify({temperatureC:r?.temp_c ?? null, humidityPct:r?.humidity ?? null,
    soilMoisturePct:r?.moisture ?? null, freshReading:!!day.readingFresh, measuredAt:r?.created_at ?? null,
    watered:day.counts.watered, chats:day.counts.chats});
  const generated = await generate(facts, guidance);
  if (generated) return {message:generated, source:"Claude"};
  let message = "Sprout says: I’d love a little hello from home. I don’t have enough fresh clues to say how my plant is doing.";
  if (r && !day.readingFresh) message = "Sprout says: My last room reading is a little old. A fresh reading would help me tell you how the windowsill feels now.";
  else if (r?.temp_c != null && r.temp_c < 16) message = "Sprout says: It feels chilly by my pot. A spot away from a draught might be worth a look.";
  else if (r?.moisture != null && r.moisture < 30) message = "Sprout says: My soil reading looks low. A gentle touch of the soil could help you decide if I need a drink.";
  else if (day.counts.chats) message = "Sprout says: We chatted today. A note from home would give us something lovely to share next time.";
  return {message, source:"Sprout’s template"};
}

async function generate(facts: string, instruction: string) {
  const direct = process.env.ANTHROPIC_API_KEY;
  if (direct && !direct.startsWith("vck_")) {
    const message = await callClaude(facts, direct, false, instruction);
    if (message) return message;
  }
  let gateway = process.env.AI_GATEWAY_API_KEY || (direct?.startsWith("vck_") ? direct : undefined);
  if (!gateway && process.env.VERCEL) {
    try { gateway = await getVercelOidcToken(); } catch { /* A deployment can have OIDC disabled. */ }
  }
  if (gateway) {
    const message = await callClaude(facts, gateway, true, instruction);
    if (message) return message;
  }
}

export async function plantUpdate(r: Pick<Reading, "temp_c" | "humidity" | "moisture" | "light">, fresh: boolean) {
  const facts = JSON.stringify({ temperatureC: r.temp_c, humidityPct: r.humidity,
    soilMoisturePct: r.moisture, lightPct: r.light, fresh });
  const instruction = "Speak as Sprout, a cheerful houseplant. Write one short sentence of at most 18 words, no preamble or emoji. Use only these measured values; null means unknown. Give one gentle plant-care interpretation, avoiding certainty about health, watering, people, or trends. If fresh is false, explicitly refer to the last reading in the past tense and avoid present-tense advice.";
  const message = await generate(facts, instruction);
  if (message) return { message, source: "Claude" };
  return { message: fresh ? "Here’s what my sensors just picked up." : "These were the last readings from my windowsill.", source: "Sensor update" };
}
