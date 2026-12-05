// GET /api/today -> everything the family page shows. Polled by components/FamilyPage.tsx.
import { connection } from "next/server";
import { getToday } from "@/lib/day";

export async function GET() {
  await connection(); // always fresh, never prerendered
  try {
    return Response.json(await getToday());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
