// GET /api/thermal -> the plant's latest 8x8 heat-map frame (tenths of a degree C), for family members only.
// The frame lives in the Sprout server's memory (server/app/thermal.py): nothing is stored anywhere.
import { currentMember, privateJson } from "@/lib/family-session";
import { db } from "@/lib/supabase";

const SERVER = process.env.SPROUT_SERVER_URL ?? "https://sprout-server-production-e797753c.up.railway.app";

export async function GET() {
  try {
    const member = await currentMember();
    if (!member) return privateJson({ error: "Open your family link to see this." }, 403);
    const { data, error } = await db().from("devices").select("device_key").eq("id", member.device_id).maybeSingle();
    if (error || !data) throw error ?? new Error("no device");
    const res = await fetch(`${SERVER}/thermal/latest`, {
      headers: { Authorization: `Bearer ${data.device_key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`server ${res.status}`);
    return privateJson(await res.json());
  } catch {
    return privateJson({ error: "Heat view unavailable." }, 503);
  }
}
