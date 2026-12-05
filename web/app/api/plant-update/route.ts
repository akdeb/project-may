import { currentMember, privateJson } from "@/lib/family-session";
import { getDevice } from "@/lib/day";
import { db } from "@/lib/supabase";
import { plantUpdate } from "@/lib/summary";

// Share only plant measurements. The full daily postcard remains an explicit family action.
const updates = new Map<string, { key: string; pending: ReturnType<typeof plantUpdate>; expires: number }>();

export async function GET() {
  try {
    const member = await currentMember();
    const device = await getDevice(member?.device_id);
    const { data: reading, error } = await db().from("readings")
      .select("created_at, temp_c, humidity, moisture, light")
      .eq("device_id", device.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    if (!reading || [reading.temp_c, reading.humidity, reading.moisture, reading.light].every(v => v == null)) {
      return privateJson({ message: "I’m waiting for a reading from my windowsill.", source: "Sensor update" });
    }
    const fresh = Date.now() - Date.parse(reading.created_at) < 600_000;
    const key = reading.created_at + String(fresh);
    let entry = updates.get(device.id);
    if (entry?.key !== key || entry.expires < Date.now()) {
      if (updates.size >= 100) updates.delete(updates.keys().next().value!);
      entry = { key, pending: plantUpdate(reading, fresh), expires: Date.now() + 600_000 };
      updates.set(device.id, entry);
    }
    const result = await entry.pending;
    if (result.source !== "Claude") entry.expires = Math.min(entry.expires, Date.now() + 60_000);
    return privateJson({ ...result, measuredAt: reading.created_at, fresh });
  } catch {
    return privateJson({ error: "The plant update is unavailable." }, 503);
  }
}
