// POST /api/summary -> writes today's family message (one LLM call) and stores it in `summaries`.
// Also fine to hit from a Vercel cron in the evening.
import { connection } from "next/server";
import { getToday } from "@/lib/day";
import { writeSummary } from "@/lib/summary";
import { db } from "@/lib/supabase";

export async function POST() {
  await connection();
  try {
    const today = await getToday();
    const result = await writeSummary(today);
    const { message } = result;
    const { error } = await db()
      .from("summaries")
      .insert({ device_id: today.device.id, day: today.day, message });
    if (error) throw error;
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
