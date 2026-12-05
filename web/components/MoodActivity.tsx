"use client";

import { useEffect, useState, type ReactNode } from "react";
import SproutScene from "./SproutScene";
import GardenArt from "./GardenArt";
import "./mood-room.css";

export const routines = ["Wind down", "Productivity", "Morning"] as const;
export type Routine = (typeof routines)[number];

const activities = {
  Morning: {
    art: "morning",
    title: "Hello, sunshine!",
    description: "Open the curtains, take a sip and choose something to look forward to.",
    detail: "3 little steps",
    action: "Start my morning",
  },
  Productivity: {
    art: "focus",
    title: "One thing at a time.",
    description: "Pick one thing you’d like to do. Sprout will keep you company.",
    detail: "Focus timer",
    action: "Start focus time",
  },
  "Wind down": {
    art: "wind",
    title: "A quiet minute.",
    description: "Settle in with Sprout and follow a breathing rhythm that feels comfortable.",
    detail: "1 minute",
    action: "Start breathing",
  },
} as const;
const morningSteps = [
  "Open the curtains or find a patch of daylight.",
  "Take a sip of water, if you’d like.",
  "Choose one thing to look forward to today.",
];
type Session = { routine: Routine; duration: number; end: number; remaining: number; step: number; task: string };
type Saved = { session: Session | null; finished: { title: string; at: number }[] };
const empty: Saved = { session: null, finished: [] };
const storage = "gogo-granny.routines.v1";

function finish(saved: Saved, at: number): Saved {
  if (!saved.session) return saved;
  const { routine, task } = saved.session;
  const title = routine === "Productivity" ? `Focus session · ${task}` : routine;
  return { session: null, finished: [{ title, at }, ...saved.finished].slice(0, 20) };
}

// Timed activities can finish while the garden is closed. Both screens resolve
// the saved deadline so they agree when the family returns.
function restoredActivities(): Saved {
  try {
    const raw = localStorage.getItem(storage);
    if (raw) {
      const old = JSON.parse(raw) as Saved;
      if (Array.isArray(old.finished) && (!old.session || routines.includes(old.session.routine))) {
        return old.session?.end && old.session.end <= Date.now() ? finish(old, old.session.end) : old;
      }
    }
  } catch { /* Private browsing may disable local storage. */ }
  return empty;
}

export function useCompletedRoutines(atHome: boolean) {
  const [done, setDone] = useState<Routine[]>([]);
  useEffect(() => {
    if (!atHome) return;
    function refresh() {
      const today = new Date().toDateString();
      const finished = restoredActivities().finished.filter(item => new Date(item.at).toDateString() === today);
      setDone(routines.filter(routine => finished.some(item => routine === "Productivity"
        ? item.title.startsWith("Focus session · ") : item.title === routine)));
    }
    const frame = requestAnimationFrame(refresh);
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener("storage", refresh);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(interval);
      window.removeEventListener("storage", refresh);
    };
  }, [atHome]);
  return done;
}

function timer(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

type Props = {
  dry: boolean; cold: boolean; eventId: number; initialRoutine?: Routine | null; children?: ReactNode;
};

export default function MoodActivity({ dry, cold, eventId, initialRoutine, children }: Props) {
  const [saved, save] = useState<Saved>(empty);
  const [choice, choose] = useState<Routine>(initialRoutine ?? "Morning");
  const [task, setTask] = useState("");
  const [minutes, setMinutes] = useState(5);
  const [now, setNow] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const restored = restoredActivities();
      save(restored);
      if (restored.session) choose(restored.session.routine);
      setNow(Date.now());
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (ready) {
      try { localStorage.setItem(storage, JSON.stringify(saved)); } catch { /* Keep this visit usable. */ }
    }
  }, [saved, ready]);

  const session = saved.session;
  const end = session?.end ?? 0;
  useEffect(() => {
    if (!end) return;
    function tick() {
      const time = Date.now();
      setNow(time);
      if (time >= end) save(current => current.session?.end === end ? finish(current, end) : current);
    }
    const id = setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [end]);

  const selected = session?.routine ?? choice;
  const activity = activities[selected];
  const remaining = session ? (end ? Math.max(0, Math.ceil((end - now) / 1000)) : session.remaining) : 0;
  const elapsed = session ? session.duration - remaining : 0;
  const paused = !!session && !end && selected !== "Morning";

  function start() {
    if (!ready || session || (choice === "Productivity" && !task.trim())) return;
    const duration = choice === "Wind down" ? 60 : choice === "Productivity" ? minutes * 60 : 0;
    const time = Date.now();
    setNow(time);
    save(current => ({ ...current, session: {
      routine: choice, duration, remaining: duration, end: duration ? time + duration * 1000 : 0, task: task.trim(), step: 0,
    } }));
  }

  function pauseOrResume() {
    const time = Date.now();
    setNow(time);
    save(current => {
      const active = current.session;
      if (!active) return current;
      if (active.end && time >= active.end) return finish(current, active.end);
      return { ...current, session: { ...active,
        remaining: active.end ? Math.ceil((active.end - time) / 1000) : active.remaining,
        end: active.end ? 0 : time + active.remaining * 1000,
      } };
    });
  }

  function nextStep() {
    const time = Date.now();
    save(current => {
      if (!current.session) return current;
      if (current.session.step === morningSteps.length - 1) return finish(current, time);
      return { ...current, session: { ...current.session, step: current.session.step + 1 } };
    });
  }

  let prompt: string = activity.description;
  if (session && selected === "Morning") prompt = morningSteps[session.step];
  if (session && selected === "Productivity") prompt = session.task;
  if (session && selected === "Wind down") {
    prompt = paused ? "Take your time. Resume when you feel ready."
      : Math.floor(elapsed / 5) % 2 ? "Gently breathe out as the halo settles." : "Breathe in gently as the halo grows.";
  }

  return <section className="routine-room" aria-label="Your routines">
    <div className="room-switch" role="group" aria-label="Choose a routine">
      {(["Morning", "Productivity", "Wind down"] as const).map(routine =>
        <button key={routine} data-mode={routine} aria-pressed={selected === routine}
          disabled={!!session && selected !== routine} onClick={() => choose(routine)}>
          <GardenArt name={activities[routine].art} className="room-mark" /><span>{routine}</span>
        </button>
      )}
    </div>

    <section className="room-panel" data-mode={selected} aria-label={selected}>
      <div className="room-scene">
        <div className="room-description">
          <span className="room-detail">{selected} <span aria-hidden="true">·</span> {activity.detail}</span>
          <h2>{activity.title}</h2>
          <p aria-live={selected === "Morning" ? "polite" : "off"}>{prompt}</p>
        </div>
        <div className="room-window">
          <i className="room-orb" aria-hidden="true" />
          <i className="room-hills" aria-hidden="true" />
          <div className="room-pot"><SproutScene dry={dry} cold={cold} eventId={eventId} routine={selected} phase={session ? elapsed : null} /></div>
        </div>
      </div>

      <div className="room-controls">
        {session && <div className="room-progress">
          <div className="room-progress-label"><strong>{selected === "Morning" ? `Step ${session.step + 1} of 3` : paused ? "Paused" : "Time left"}</strong>
            {selected !== "Morning" && <output aria-live="off">{timer(remaining)}</output>}</div>
          <progress aria-label="Routine progress" value={selected === "Morning" ? session.step + 1 : elapsed} max={selected === "Morning" ? morningSteps.length : session.duration} />
        </div>}
        {!session && selected === "Productivity" && <div className="room-fields">
          <label>Your task<input maxLength={100} value={task} placeholder="Write a birthday card" onChange={e => setTask(e.target.value)} /></label>
          <label>Focus time<select value={minutes} onChange={e => setMinutes(Number(e.target.value))}>{[1, 5, 15, 25].map(value => <option key={value} value={value}>{value} min</option>)}</select></label>
        </div>}
        <div className="room-actions">
          {!session && <button className="room-primary" disabled={!ready || (selected === "Productivity" && !task.trim())} onClick={start}>{activity.action}<span aria-hidden="true">→</span></button>}
          {session && <><button className="room-primary" onClick={selected === "Morning" ? nextStep : pauseOrResume}>
            {selected === "Morning" ? session.step === 2 ? "Finish morning" : "Next step" : paused ? "Resume" : "Pause"}
          </button><button className="room-secondary" onClick={() => save(current => ({ ...current, session: null }))}>End activity</button></>}
        </div>
      </div>
    </section>

    {saved.finished.length > 0 && <details className="room-history"><summary>Completed activities <span>{saved.finished.length}</span></summary>
      <ul>{saved.finished.map(item => <li key={item.at}><strong>{item.title}</strong><time dateTime={new Date(item.at).toISOString()}>{new Date(item.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time></li>)}</ul>
    </details>}
    {children && <div className="room-context">{children}</div>}
  </section>;
}
