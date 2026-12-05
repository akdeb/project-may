import type { Today } from "./day";

export async function writeSummary(day: Today) {
  const fresh = day.readingFresh;
  const r = day.latest;
  const facts = {temperatureC:r?.temp_c ?? null, humidityPct:r?.humidity ?? null, soilMoisturePct:r?.moisture ?? null,
    freshReading:!!fresh, measuredAt:r?.created_at ?? null, watered:day.counts.watered, chats:day.counts.chats};
  const fallback=!fresh && r ? "Sprout says: My last room reading is a little old. A fresh reading would help me tell you how the windowsill feels now." : r?.temp_c!=null && r.temp_c<16 ? "Sprout says: It feels chilly by my pot. A spot away from a draught might be worth a look." :
    r?.moisture!=null && r.moisture<30 ? "Sprout says: My soil reading looks low. A gentle touch of the soil could help you decide if I need a drink." :
    day.counts.chats ? "Sprout says: We chatted today. A note from home would give us something lovely to share next time." :
    "Sprout says: I’d love a little hello from home. I don’t have enough fresh clues to say how my plant is doing.";
  const result={message:fallback,source:"Sprout’s template"};
  if(!process.env.ANTHROPIC_API_KEY)return result;
  try {
    const res=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",cache:"no-store",signal:AbortSignal.timeout(12000),
      headers:{"content-type":"application/json","anthropic-version":"2023-06-01","x-api-key":process.env.ANTHROPIC_API_KEY},
      body:JSON.stringify({model:process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",max_tokens:160,
        system:"You are Sprout writing a tiny postcard to family abroad. Start with Sprout says: and write two short, warm sentences. Relate available fresh room or soil measurements to a tentative plant-care suggestion. No diagnosis of a plant or person, no claim about human health or safety. If a reading is old, you can interpret it only in the past tense and say a fresh reading would help. Missing values mean unknown. A chat count says only that a chat happened. Never invent conversation content or infer plant species. If there are few clues, invite a hello. No lists.",
        messages:[{role:"user",content:JSON.stringify(facts)}]})});
    if(!res.ok)return result;
    const data=await res.json();
    const text=data.content?.find((part:{type:string})=>part.type==="text")?.text?.trim();
    return text?{message:text,source:"Claude"}:result;
  }catch{return result;}
}
