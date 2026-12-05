"use client";
// The family page: today's message from Sprout, a few glanceable tiles, and the day's timeline.
// Polls /api/today every 10 s so the demo updates live when someone waters the plant.
import { useCallback, useEffect, useState } from "react";
import type { Today } from "@/lib/day";

const POLL_MS = 10_000;

const EVENT_LABEL: Record<string, (d: Record<string, unknown>) => string> = {
  watered: (d) => `Watered me${d.from != null && d.to != null ? ` (soil ${d.from}% → ${d.to}%)` : ""}`,
  overwatered: () => "Gave me a big drink, maybe too big",
  thirsty: () => "I started getting thirsty",
  visit: () => "Came to say hello",
  chat: () => "We had a chat",
  cold: (d) => `The room got chilly${d.temp_c != null ? ` (${d.temp_c}°C)` : ""}`,
  hot: (d) => `The room got warm${d.temp_c != null ? ` (${d.temp_c}°C)` : ""}`,
  quiet: (d) => `Haven't seen anyone for a while${d.hours != null ? ` (${d.hours} h)` : ""}`,
  family_message: (d) => `Message for you: “${String(d.message ?? "")}”`,
  boot: () => "I woke up (power on)",
};

const EVENT_ICON: Record<string, string> = {
  watered: "💧", overwatered: "🌊", thirsty: "🥀", visit: "👋", chat: "💬",
  cold: "🧣", hot: "☀️", quiet: "🕰️", family_message: "💌", boot: "🌱",
};

function ago(iso: string | null | undefined, now: number) {
  if (!iso) return "never";
  const m = Math.round((now - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

export default function FamilyPage() {
  const [data, setData] = useState<Today | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [now, setNow] = useState(0); // set on each fetch, so render stays pure

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/today", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? res.statusText);
      setData(json);
      setNow(Date.now());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  async function askSprout() {
    setWriting(true);
    try {
      const res = await fetch("/api/summary", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? res.statusText);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setWriting(false);
    }
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <p className="text-lg text-stone-500">{error ? `Couldn't reach Sprout: ${error}` : "Checking on Sprout…"}</p>
      </main>
    );
  }

  const { device, latest, counts, events, summary } = data;
  const tz = device.timezone;
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const online = device.last_seen_at && now - new Date(device.last_seen_at).getTime() < 5 * 60_000;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-5 pb-16">
      <header className="flex items-center justify-between pt-4">
        <div>
          <p className="text-sm uppercase tracking-wide text-stone-500">{device.owner_name}&apos;s windowsill</p>
          <h1 className="text-3xl font-semibold text-stone-900">🌱 {device.plant_name}</h1>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm ${online ? "bg-green-100 text-green-800" : "bg-stone-200 text-stone-600"}`}>
          {online ? "online" : `seen ${ago(device.last_seen_at, now)}`}
        </span>
      </header>

      <section className="rounded-3xl bg-green-50 p-6 shadow-sm ring-1 ring-green-100">
        <p className="text-xl leading-relaxed text-stone-800">
          {summary?.message ?? `No update yet today. Tap below and ${device.plant_name} will tell you how the day's going.`}
        </p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-sm text-stone-500">{summary ? `written ${ago(summary.created_at, now)}` : ""}</span>
          <button
            onClick={askSprout}
            disabled={writing}
            className="rounded-full bg-green-700 px-5 py-2 text-white transition hover:bg-green-800 disabled:opacity-60"
          >
            {writing ? "Asking…" : summary ? "Refresh update" : "Ask Sprout"}
          </button>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Watered" value={String(counts.watered)} hint="today" />
        <Tile label="Visits" value={String(counts.visits)} hint="today" />
        <Tile label="Chats" value={String(counts.chats)} hint="today" />
        <Tile
          label="Room"
          value={latest?.temp_c != null ? `${Math.round(latest.temp_c)}°C` : "–"}
          hint={latest?.humidity != null ? `${Math.round(latest.humidity)}% humid` : ""}
        />
        <Tile
          label="Soil"
          value={latest?.moisture != null ? `${Math.round(latest.moisture)}%` : "–"}
          hint={latest?.moisture != null ? (latest.moisture < 30 ? "thirsty" : latest.moisture > 75 ? "soaked" : "happy") : ""}
        />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-stone-800">Today</h2>
        {events.length === 0 ? (
          <p className="text-stone-500">Nothing yet today.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {events.map((e) => (
              <li key={e.id} className="flex items-start gap-3 rounded-2xl bg-white p-3 ring-1 ring-stone-100">
                <span className="text-xl" aria-hidden>{EVENT_ICON[e.kind] ?? "•"}</span>
                <span className="flex-1 text-stone-800">{(EVENT_LABEL[e.kind] ?? (() => e.kind))(e.detail ?? {})}</span>
                <time className="text-sm tabular-nums text-stone-500">{time(e.created_at)}</time>
              </li>
            ))}
          </ol>
        )}
      </section>

      <footer className="text-center text-xs text-stone-400">
        Sprout shares what it notices around the plant. It is not a medical or emergency device.
        {error && <span className="block text-red-500">Last refresh failed: {error}</span>}
      </footer>
    </main>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-stone-100">
      <p className="text-sm text-stone-500">{label}</p>
      <p className="text-2xl font-semibold tabular-nums text-stone-900">{value}</p>
      {hint ? <p className="text-xs text-stone-400">{hint}</p> : null}
    </div>
  );
}
