"use client";
import { useCallback, useEffect, useState } from "react";
import type { Today } from "@/lib/day";
import { startDay, move, type Gesture } from "@/lib/demo-window";
import { demoPostcard } from "@/lib/demo-postcard";
import SproutScene from "./SproutScene";
import Notes from "./Notes";
import DeviceNudges from "./DeviceNudges";
import MoodActivity from "./MoodActivity";

const tabs=["Messages","GoGo mood","Her day","Nudges"] as const;
const glyphs=["✉","✿","☀","♡"];
export default function FamilyPage({demo=false,startOnNudges=false}: {demo?:boolean;startOnNudges?:boolean}) {
  const [tab,select]=useState<typeof tabs[number]>(startOnNudges?"Nudges":"Messages");
  const [day,setDay]=useState<Today|null>(null);
  const [sample,setSample]=useState(startDay);
  const [problem,setProblem]=useState("");
  const [reading,setReading]=useState(false);
  const [insight,setInsight]=useState("");
  const [provider,setProvider]=useState("");
  const openNudges=useCallback(()=>select("Nudges"),[]);
  const load=useCallback(async(signal?:AbortSignal)=>{
    try {
      const res=await fetch("/api/today",{cache:"no-store",signal});
      if(!res.ok)throw Error();
      const current=await res.json();
      if(!signal?.aborted){setDay(current);setProblem("");}
    } catch {if(!signal?.aborted)setProblem("Sprout couldn’t fetch an update.");}
  },[]);
  useEffect(()=>{
    if(demo)return;
    const controller=new AbortController();
    const poll=()=>void load(controller.signal);
    poll(); const interval=setInterval(poll,10000);
    return ()=>{controller.abort();clearInterval(interval);};
  },[load,demo]);
  const data=demo?demoPostcard(sample):day;
  const name=data?.profile?.preferred_name || data?.device.owner_name || "Gran";
  const photo=data?.profile?.photo_url;
  const recent=data?.latest;
  const fresh=!!recent && (demo || !!data?.readingFresh);
  const dry=fresh && recent?.moisture!=null && recent.moisture<30;
  const cold=fresh && recent?.temp_c!=null && recent.temp_c<16;
  const events=data?.events ?? [];
  const messageEvents=events.filter(e=>e.kind==="family_message" && typeof e.detail?.message==="string");
  const latestKind=events[0]?.kind;
  const goodMorning=data?.firstMoment && Number(new Intl.DateTimeFormat("en-GB",{hour:"2-digit",hourCycle:"h23",timeZone:data.device.timezone}).format(new Date(data.firstMoment)))<12;
  const clockTime=data ? new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:data.device.timezone}).format(new Date()) : "";
  const quiet=latestKind==="quiet" || (fresh && !data?.firstMoment && clockTime>=(data?.profile?.checkin_cutoff ?? "10:00").slice(0,5));
  const moments=[goodMorning?"A morning hello from the windowsill.":"",data?.counts.chats?`Sprout and ${name} chatted today.`:"",data?.counts.watered?"Sprout got a drink today.":""].filter(Boolean);
  async function ask(){
    setReading(true);
    try {
      if(demo){setInsight(cold?"The sample room feels chilly. A spot away from a draught might suit me.":dry?"My pot looks a little dry in this sample. Feel the soil before adding water.":"My windowsill feels cosy today.");setProvider("Demo");return;}
      const res=await fetch("/api/summary",{method:"POST"});
      if(!res.ok)throw Error();
      const result=await res.json();setInsight(result.message);setProvider(result.source);
    }catch{setInsight("Sprout couldn’t write a postcard just now. Please try again.");setProvider("");}
    finally{setReading(false);}
  }
  return <main className="gg postcard">
    <header className="gg-bar"><div className="gg-brand"><span aria-hidden>✿</span> GoGo Granny</div><small>{demo?"Demo day":"Family windowsill"}</small></header>
    <section className="mascot-stage" aria-label="Sprout on the windowsill">
      <div className="plant-halo"><SproutScene dry={dry} cold={cold} eventId={events[0]?.id ?? 0} routine={null} phase={null}/></div>
      <h1>{data?.device.plant_name || "Sprout"}</h1>
    </section>
    <nav className="gg-nav" aria-label="Family page">{tabs.map((t,i)=><button key={t} data-slot={i} aria-pressed={tab===t} onClick={()=>select(t)}><span aria-hidden>{glyphs[i]}</span>{t}</button>)}</nav>
    {problem && !demo && <p role="status">{problem} <button onClick={()=>load()}>Try again</button></p>}
    {tab==="Messages" && <section className="gg-content"><h2>{photo?.startsWith("https://") && <span className="family-photo" style={{backgroundImage:`url(${JSON.stringify(photo)})`}}/>}Messages</h2>
      {(demo||data?.family) ? <Notes name={name} demo={demo}/> : data && <p>Open your private family link to send a note.</p>}
      {messageEvents.map(e=><blockquote key={e.id}><p>“{String(e.detail.message)}”</p><cite>{name} sent this through Sprout</cite></blockquote>)}
      {!messageEvents.length && (demo || data?.family || !data) && <p>{data?"No new hellos yet.":"Opening the windowsill…"}</p>}</section>}
    {tab==="Her day" && <section className="gg-content"><h2>Her day</h2>
      <p className="postcard-text">{insight || data?.summary?.message || (moments[0] ?? "Sprout has a place for today’s little moments.")}</p>
      <button className="gg-primary" onClick={ask} disabled={reading||!data}>{reading?"Writing…":"Ask Sprout"}</button>
      {provider && <small className="post-source">{provider}</small>}
      {moments.length>0 && <ul className="moments">{moments.map(m=><li key={m}>{m}</li>)}</ul>}</section>}
    {tab==="GoGo mood" && <MoodActivity dry={dry} cold={cold} eventId={events[0]?.id ?? 0}><p>{cold?"A chilly windowsill today.":"Share a moment with Sprout."}</p></MoodActivity>}
    {tab==="Nudges" && <section className="gg-content"><h2>Nudges</h2><p className="postcard-text">{!data?"Waiting for a little news from Sprout.":!data.family&&!demo?"Send a little hello through your family link.":quiet?`It’s been quiet on the windowsill. Maybe give ${name} a call?`:cold?`It felt chilly by the window. A good reason to call and say hello to ${name}.`:`A little hello could make ${name}’s day.`}</p></section>}
    {(demo||data?.family) && <DeviceNudges event={events[0]} demo={demo} visible={tab==="Nudges"} open={openNudges}/>}
    {demo && <details className="gg-demo"><summary>Try a demo moment</summary><div className="gg-actions">{(["Walk up","Water plant","Cool room","Warm room","Daily chat","Send hello"] as Gesture[]).map(g=><button key={g} onClick={()=>{setSample(d=>move(d,g));setInsight("");if(g==="Send hello")select("Messages");}}>{g}</button>)}</div></details>}
    <footer>Sprout is a companion. It cannot detect falls, illness or emergencies.</footer>
  </main>;
}
