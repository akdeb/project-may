"use client";
import { useCallback, useEffect, useState } from "react";
import type { Today } from "@/lib/day";
import { startDay, move, type Gesture } from "@/lib/demo-window";
import { demoPostcard } from "@/lib/demo-postcard";
import PlantHome from "./PlantHome";
import Notes from "./Notes";
import DeviceNudges from "./DeviceNudges";
import MoodActivity from "./MoodActivity";

type View = "Home" | "Messages" | "GoGo mood" | "Her day" | "Nudges";
const pages = ["Home", "Activity", "Family"] as const;
const icons = ["M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z", "M4 5h16v16H4z M8 2v6 M16 2v6 M4 10h16 M8 14h2 M14 14h2", "M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 21v-2a7 7 0 0 1 14 0v2z M16 5a4 4 0 0 1 0 7 M19 15c2 1 3 3 3 6"];
export default function FamilyPage({demo=false,startOnNudges=false}: {demo?:boolean;startOnNudges?:boolean}) {
  const [tab,select]=useState<View>(startOnNudges?"Nudges":"Home");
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
  const page = tab === "Home" ? "Home" : tab === "Her day" || tab === "GoGo mood" ? "Activity" : "Family";
  const homeName = name === "Gran" ? "Granny" : name;
  return <main className="gg postcard granny-app">
    <header className="granny-bar"><button onClick={()=>select("Home")} aria-label="GoGo Grandma home"><span aria-hidden>✳</span> GoGo Grandma</button>{demo && <small>Demo day</small>}</header>
    {tab === "Home" && <PlantHome day={data} demo={demo} name={homeName} checkIn={()=>select("Messages")}/>}
    {page !== "Home" && <div className="granny-subnav">{(page === "Activity" ? ["Her day","GoGo mood"] as const : ["Messages","Nudges"] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>select(t)}>{t}</button>)}</div>}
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
    <nav className="plant-nav" aria-label="Main navigation">{pages.map((p,i)=><button key={p} aria-current={page===p?"page":undefined} onClick={()=>select(p==="Activity"?"Her day":p==="Family"?"Messages":"Home")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[i]}/></svg>{p}</button>)}</nav>
    <footer>Sprout is a companion. It cannot detect falls, illness or emergencies.</footer>
  </main>;
}
