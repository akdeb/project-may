"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import SproutScene from "./SproutScene";

export const routines = ["Wind down", "Productivity", "Morning"] as const;
export type Routine = (typeof routines)[number];
const symbols = ["☾", "◎", "☀"];
const morningSteps = ["Open the curtains or find a patch of daylight.", "Take a sip of water, if you’d like.", "Choose one thing to look forward to today."];
type Session = { routine: Routine; duration: number; end: number; remaining: number; step: number; task: string };
type Saved = { session: Session | null; finished: { title: string; at: number }[] };
const empty: Saved = { session: null, finished: [] };
const storage = "gogo-granny.routines.v1";
function finish(s: Saved, at: number): Saved {
  if (!s.session) return s;
  const title = s.session.routine === "Productivity" ? `Focus session · ${s.session.task}` : s.session.routine;
  return {session:null, finished:[{title,at}, ...s.finished].slice(0,20)};
}
function timer(seconds: number) {
  return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`;
}

export default function MoodActivity({dry,cold,eventId,children}: {dry:boolean;cold:boolean;eventId:number;children:ReactNode}) {
  const [saved,save] = useState<Saved>(empty);
  const [choice,choose] = useState<Routine | null>(null);
  const [task,setTask] = useState("");
  const [minutes,setMinutes] = useState(5);
  const [now,setNow] = useState(0);
  const [ready,setReady] = useState(false);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      try {
        const raw=localStorage.getItem(storage);
        if(raw){
          const old=JSON.parse(raw) as Saved;
          if(Array.isArray(old.finished) && (!old.session || routines.includes(old.session.routine))){
            const current = old.session?.end && old.session.end <= Date.now() ? finish(old,old.session.end) : old;
            save(current); choose(current.session?.routine ?? null);
          }
        }
      } catch { /* Local storage is optional. */ }
      setNow(Date.now()); setReady(true);
    });
    return ()=>cancelAnimationFrame(frame);
  },[]);
  useEffect(()=>{
    if(ready) try{localStorage.setItem(storage,JSON.stringify(saved));}catch{/* Keep the current visit usable. */}
  },[saved,ready]);
  const session=saved.session;
  const end=session?.end ?? 0;
  useEffect(()=>{
    if(!end)return;
    function tick(){
      const t=Date.now(); setNow(t);
      if(t>=end)save(s=>s.session?.end===end ? finish(s,end) : s);
    }
    const id=setInterval(tick,250);
    document.addEventListener("visibilitychange",tick);
    return ()=>{clearInterval(id);document.removeEventListener("visibilitychange",tick);};
  },[end]);
  const selected=session?.routine ?? choice;
  const remaining=session ? end ? Math.max(0,Math.ceil((end-now)/1000)) : session.remaining : 0;
  function start(){
    if(!choice || (choice==="Productivity" && !task.trim()))return;
    const duration=choice==="Wind down"?60:choice==="Productivity"?minutes*60:0;
    const t=Date.now();setNow(t);
    save(s=>({...s,session:{routine:choice,duration,remaining:duration,end:duration?t+duration*1000:0,task:task.trim(),step:0}}));
  }
  function pauseOrResume(){
    if(!session)return;
    const t=Date.now();setNow(t);
    if(end && t>=end){save(s=>finish(s,end));return;}
    save({...saved,session:{...session,remaining:end?Math.ceil((end-t)/1000):session.remaining,end:end?0:t+session.remaining*1000}});
  }
  return <section className="mood-activity" data-routine={selected ?? "Base"}>
    <div className="mood-stage">
      <div className="mood-copy"><small>GoGo mood</small>
        <h1>{selected ?? "Sprout"}<span>.</span></h1>
        {!selected ? children : selected==="Morning" ? <p>{session ? morningSteps[session.step] : "Greet the day with three small things you can do beside Sprout."}</p> :
          selected==="Wind down" ? <p>{session ? end ? (Math.floor((session.duration-remaining)/5)%2 ? "Let your breath out as the halo settles." : "Follow the widening halo with an easy breath in.") : "Paused. Take your time." : "Follow Sprout’s blue halo for one quiet minute. Breathe at your own pace."}</p> :
          <p>{session ? session.task : "Pick one small task and give it your attention until the timer ends."}</p>}
        {session && <strong className="mood-clock">{session.routine==="Morning" ? `Step ${session.step+1} of 3` : timer(remaining)}</strong>}
      </div>
      <div className="mood-glass"><SproutScene dry={dry} cold={cold} eventId={eventId} routine={selected} phase={session ? session.duration-remaining : null}/></div>
    </div>
    <div className="mood-picker" aria-label="Choose an activity">
      {routines.map((r,i)=><button key={r} data-choice={r} aria-pressed={selected===r} disabled={!!session && r!==selected} onClick={()=>choose(choice===r && !session ? null:r)}><b aria-hidden>{symbols[i]}</b>{r}</button>)}
    </div>
    {selected && <div className="mood-controls">
      {!session && selected==="Productivity" && <div className="mood-task"><label>One task<input maxLength={100} value={task} placeholder="e.g. Write a birthday card" onChange={e=>setTask(e.target.value)}/></label>
        <label>Focus time<select value={minutes} onChange={e=>setMinutes(Number(e.target.value))}>{[1,5,15,25].map(v=><option key={v} value={v}>{v} min</option>)}</select></label></div>}
      {!session ? <button disabled={!ready || selected==="Productivity"&&!task.trim()} onClick={start}>Start {selected.toLowerCase()}</button> :
        <>{session.routine==="Morning" ? <button onClick={()=>save(s=>!s.session?s:s.session.step===2?finish(s,Date.now()):{...s,session:{...s.session,step:s.session.step+1}})}>{session.step===2?"Finish morning":"Next step"}</button> :
          <button onClick={pauseOrResume}>{end?"Pause":"Resume"}</button>}
          <button className="mood-secondary" onClick={()=>{save(s=>({...s,session:null}));choose(null);}}>End activity</button></>}
    </div>}
    {saved.finished.length>0 && <details className="mood-history"><summary>Completed activities · {saved.finished.length}</summary><ul>{saved.finished.map(f=><li key={f.at}>{f.title} <time>{new Date(f.at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</time></li>)}</ul></details>}
  </section>;
}
