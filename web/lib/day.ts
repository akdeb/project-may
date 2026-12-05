// Everything the family page shows for "today" in the plant's timezone.
import { db, type Device, type Reading, type SproutEvent, type Summary } from "./supabase";

export type Today = {
  device: Device;
  day: string; // YYYY-MM-DD in the plant's timezone
  profile?: {preferred_name: string | null; photo_url: string | null; checkin_cutoff: string | null} | null;
  family?:boolean;
  readingFresh?: boolean;
  firstMoment?: string | null;
  latest: Reading | null;
  events: SproutEvent[];
  counts: { watered: number; visits: number; chats: number; cold: number; messages: number };
  summary: Summary | null;
};

const DEVICE_COLUMNS = "id, plant_name, owner_name, family_name, timezone, last_seen_at";

// SPROUT_DEVICE_ID picks the plant; otherwise the first one (fine for a single-plant demo).
export async function getDevice(scopedId?:string): Promise<Device> {
  const q = db().from("devices").select(DEVICE_COLUMNS);
  const id = scopedId ?? process.env.SPROUT_DEVICE_ID;
  const { data, error } = id
    ? await q.eq("id", id).maybeSingle()
    : await q.order("created_at").limit(1).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("No device found. Run supabase/seed.sql or insert a row into devices.");
  return data as Device;
}

// Midnight today in `timezone`, as a UTC instant, plus the local date string.
export function startOfDay(timezone: string, now = new Date()) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(now); // YYYY-MM-DD
  const local = new Date(now.toLocaleString("en-US", { timeZone: timezone }));
  const offsetMs = now.getTime() - local.getTime();
  const midnightLocal = new Date(`${day}T00:00:00Z`).getTime();
  return { day, iso: new Date(midnightLocal + offsetMs).toISOString() };
}

export async function getToday(scopedId?:string): Promise<Today> {
  const device = await getDevice(scopedId);
  const { day, iso } = startOfDay(device.timezone);
  const supabase = db();

  const [latestRes, eventsRes, summaryRes, profileRes, firstRes] = await Promise.all([
    supabase
      .from("readings")
      .select("created_at, moisture, temp_c, humidity, distance_cm, presence, light")
      .eq("device_id", device.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("events")
      .select("id, created_at, kind, detail")
      .eq("device_id", device.id)
      .gte("created_at", iso)
      .order("created_at", { ascending: false }),
    supabase
      .from("summaries")
      .select("day, message, created_at")
      .eq("device_id", device.id)
      .eq("day", day)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("profiles").select("preferred_name,photo_url,checkin_cutoff").eq("device_id",device.id).maybeSingle(),
    supabase.from("readings").select("created_at").eq("device_id",device.id).gte("created_at",iso).order("created_at").limit(1).maybeSingle(),
  ]);
  for (const result of [latestRes,eventsRes,summaryRes,profileRes,firstRes]) if(result.error) throw result.error;

  const events = (eventsRes.data ?? []) as SproutEvent[];
  const count = (k: string) => events.filter((e) => e.kind === k).length;
  return {
    device,
    day,
    profile:profileRes.data,
    readingFresh: !!latestRes.data && Date.now()-Date.parse(latestRes.data.created_at)<600000,
    firstMoment:[firstRes.data?.created_at, ...events.filter(e=>e.kind==="visit").map(e=>e.created_at)].filter(Boolean).sort()[0] ?? null,
    latest: (latestRes.data as Reading) ?? null,
    events,
    counts: {
      watered: count("watered"),
      visits: count("visit"),
      chats: count("chat"),
      cold: count("cold"),
      messages: count("family_message"),
    },
    summary: (summaryRes.data as Summary) ?? null,
  };
}
