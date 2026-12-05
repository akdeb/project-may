"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import FamilyAccessForm from "./FamilyAccessForm";
import type { Today } from "@/lib/day";
import { startDay, move, type Gesture } from "@/lib/demo-window";
import { demoPostcard } from "@/lib/demo-postcard";
import Notes from "./Notes";
import DeviceNudges from "./DeviceNudges";
import MoodActivity, {type Routine, useCompletedRoutines} from "./MoodActivity";
import GardenIcon from "./GardenIcon";
import GardenArt from "./GardenArt";
import GardenScene from "./GardenScene";
import PlantObservation from "./PlantObservation";
import ThermalView from "./ThermalView";
import "./family-garden.css";

const views = [
  {key:"home", label:"Windowsill", short:"Home", icon:"home"},
  {key:"messages", label:"Postbox", short:"Postbox", icon:"mail"},
  {key:"mood", label:"GoGo mood", short:"Mood", icon:"mood"},
  {key:"day", label:"Her day", short:"Her day", icon:"day"},
  {key:"nudges", label:"Nudges", short:"Nudges", icon:"bell"},
] as const;
type View = (typeof views)[number]["key"];
const activities = [
  {name:"Morning", art:"morning", detail:"A bright start", length:"3 steps"},
  {name:"Productivity", art:"focus", detail:"One small focus", length:"Focus timer"},
  {name:"Wind down", art:"wind", detail:"A slower breath", length:"1 minute"},
] as const;
const livePostbox="/?view=postbox#messages";
const demoActions: Gesture[] = ["Walk up","Water plant","Cool room","Warm room","Daily chat","Send hello"];

function ReadingCard({day, demo}: {day:Today|null; demo:boolean}) {
  const r=day?.latest;
  const values=[
    {icon:"temp", label:"Room temp", value:r?.temp_c, unit:"°C"},
    {icon:"drop", label:"Humidity", value:r?.humidity, unit:"%"},
    {icon:"soil", label:"Soil moisture", value:r?.moisture, unit:"%"},
  ];
  if(r?.light!=null)values.push({icon:"sun",label:"Light",value:r.light,unit:"%"});
  return <section className="garden-panel readings"><div className="panel-title"><GardenIcon name="mood"/><h2>Plant check-in</h2></div>
    <p className="card-caption">{demo?"From the demo windowsill":r?(day?.readingFresh?"Fresh from the windowsill":"Last available readings"):"Waiting for the pot to connect"}</p>
    <dl>{values.map(({icon,label,value,unit})=><div key={icon}><dt><span className={'metric-icon '+icon}><GardenIcon name={icon} size={18}/></span>{label}</dt>
      <dd>{value==null?<span className="no-reading">No reading</span>:`${Math.round(value*10)/10}${unit}`}</dd></div>)}</dl>
    <PlantObservation day={day} demo={demo}/>
  </section>;
}

export default function FamilyPage({demo=false,initialView="home"}: {demo?:boolean;initialView?:"home"|"messages"|"nudges"}) {
  const [view,setView]=useState<View>(initialView);
  const completed=useCompletedRoutines(view==="home");
  const [routine,setRoutine]=useState<Routine|null>(null);
  const [day,setDay]=useState<Today|null>(null);
  const [sample,setSample]=useState(startDay);
  const [problem,setProblem]=useState(false);
  const [reading,setReading]=useState(false);
  const [insight,setInsight]=useState("");
  const [provider,setProvider]=useState("");
  const linkInfo=useRef<HTMLDialogElement>(null);
  const onHash=useCallback(()=>{
    const [key,mode]=window.location.hash.slice(1).split("/");
    if(demo && key==="messages"){window.location.replace(livePostbox);return;}
    const route=views.find(v=>v.key===key)?.key ?? initialView;
    setView(route);
    setRoutine(activities.find(a=>a.art===mode)?.name ?? null);
    window.scrollTo(0,0);
  },[initialView,demo]);
  useEffect(()=>{
    if(window.location.hash)queueMicrotask(onHash);
    window.addEventListener("hashchange",onHash);
    return ()=>window.removeEventListener("hashchange",onHash);
  },[onHash]);
  const openNudges=useCallback(()=>{window.location.hash="nudges";},[]);
  const load=useCallback(async(signal?:AbortSignal)=>{
    try{
      const res=await fetch("/api/today",{cache:"no-store",signal});
      if(!res.ok)throw Error();
      const result:Today=await res.json();
      if(!signal?.aborted){setDay(result);setProblem(false);}
    }catch{if(!signal?.aborted)setProblem(true);}
  },[]);
  useEffect(()=>{
    if(demo)return;
    const controller=new AbortController();
    const poll=()=>void load(controller.signal);
    poll();const interval=setInterval(poll,10000);
    return ()=>{controller.abort();clearInterval(interval);};
  },[load,demo]);
  const data=demo?demoPostcard(sample):day;
  const name=data?.profile?.preferred_name || data?.device.owner_name || "Gran";
  const plant=data?.device.plant_name || "Sprout";
  const photo=data?.profile?.photo_url;
  const family=demo || !!data?.family;
  const recent=data?.latest;
  const fresh=!!recent && (demo || !!data?.readingFresh);
  const dry=fresh && recent?.moisture!=null && recent.moisture<30;
  const cold=fresh && recent?.temp_c!=null && recent.temp_c<16;
  const events=data?.events ?? [];
  const messages=events.filter(e=>e.kind==="family_message" && typeof e.detail?.message==="string");
  const zone=data?.device.timezone || "Europe/London";
  const hour=(stamp:Date)=>new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:zone}).format(stamp);
  const morning=data?.firstMoment && hour(new Date(data.firstMoment))<"12:00";
  const quiet=events[0]?.kind==="quiet" || (fresh && !data?.firstMoment && hour(new Date())>=(data?.profile?.checkin_cutoff ?? "10:00").slice(0,5));
  const moments=[morning?"A morning hello at the windowsill.":"",data?.counts.chats?`${name} and Sprout chatted today.`:"",data?.counts.watered?"Sprout got a drink today.":""].filter(Boolean);
  const today=data?.day?new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"long",weekday:"long",timeZone:"UTC"}).format(new Date(data.day+"T12:00:00Z")):"";
  const nudge=family && quiet?`The windowsill has been quiet. Maybe give ${name} a call?`:cold?`It felt chilly by the pot. Perhaps call ${name} for a catch-up.`:`A note or a call could make ${name}’s day.`;
  async function ask(){
    setReading(true);
    try{
      if(demo){
        setInsight(cold?"My windowsill feels chilly in this demo. Could we check for a draught?":dry?"My soil reading is low in this demo. Feel the soil before deciding if I need a drink.":"My windowsill feels cosy in this demo. It’s a lovely time for a hello.");setProvider("Demo postcard");return;
      }
      const res=await fetch("/api/summary",{method:"POST"});
      if(!res.ok)throw Error();
      const result=await res.json();setInsight(result.message);setProvider(result.source);
    }catch{setInsight("Sprout couldn’t write a postcard this time. You can try again.");setProvider("");}
    finally{setReading(false);}
  }
  const linkButton=<button className="garden-textlink" onClick={()=>linkInfo.current?.showModal()}><GardenIcon name="link" size={17}/>About the family link</button>;
  const postboxHref=demo?livePostbox:"#messages";
  const nav=views.map(v=><a href={v.key==="messages"?postboxHref:'#'+v.key} key={v.key} aria-current={view===v.key?"page":undefined} className={'nav-item nav-'+v.key}>
    <span className="nav-icon"><GardenIcon name={v.icon}/></span><span className="nav-long">{v.label}</span><span className="nav-short">{v.short}</span></a>);
  return <div className="garden-app">
    <aside className="garden-rail"><a href="#home" className="garden-brand" aria-label="GoGo Granny home"><GardenArt name="sprout"/><span>GoGo Granny</span></a>
      <nav aria-label="Main navigation">{nav}</nav><div className="rail-foot">{linkButton}</div></aside>
    <main className="garden-main" id="garden-main">
      <header className="garden-top"><a className="mobile-brand garden-brand" href="#home"><GardenArt name="sprout"/>GoGo Granny</a>
        <span className="garden-crumb"><GardenIcon name="mood" size={18}/> Family garden</span>
        <button className="family-access" onClick={()=>linkInfo.current?.showModal()} aria-label="Family link information"><GardenIcon name="heart" size={16}/>{demo?"Demo garden":family?"Family access":"Family link"}</button></header>
      <div className="garden-heading"><h1>{view==="home"?"The windowsill":views.find(v=>v.key===view)?.label}</h1>
        {today && <span><GardenIcon name="day" size={16}/>{today}</span>}</div>
      {problem && !demo && <div className="garden-status" role="status">Sprout couldn’t fetch a fresh update. <button onClick={()=>void load()}>Try again</button></div>}
      {view==="home" && <div className="garden-columns">
        <div className="garden-primary">
          <section className="garden-hero"><GardenScene dry={dry} cold={cold} eventId={events[0]?.id ?? 0}/>
            <div className="hero-copy"><span className="speech-label"><span/> {plant} says</span><h2>Say hi to {name}!</h2><p>Leave a little hello in our family postbox.</p>
              <a className="garden-btn hero-action" href={postboxHref}><GardenIcon name="mail" size={18}/>Open postbox</a></div>
          </section>
          <section className="garden-modes"><div className="section-head"><div><h2>GoGo mood</h2><p>Pick a little ritual to do with {plant}.</p></div><span className="routine-progress" aria-label={`${completed.length} of 3 routines completed here today`}><span aria-hidden="true">{activities.map(a=><i className={completed.includes(a.name)?"done":""} key={a.name}/>)}</span>{completed.length}/3 today</span></div>
            <div className="mode-grid">{activities.map(a=><a key={a.art} className={'mode-tile mode-'+a.art} href={'#mood/'+a.art}>
              <div className="mode-picture"><GardenArt name={a.art}/></div><strong>{a.name}</strong><span>{a.detail}</span><div className="mode-bottom"><small>{completed.includes(a.name)?"Done today ✓":a.length}</small><GardenIcon name="chevron" size={15}/></div>
            </a>)}</div></section>
          <section className="garden-panel home-postbox"><GardenArt name="letter"/><div><h2>Family postbox</h2>
            <p>{messages.length?String(messages[0].detail.message):`A home for your notes and ${name}’s hellos.`}</p></div><a href={postboxHref} className="icon-link" aria-label="Open family postbox"><GardenIcon name="arrow"/></a></section>
          {family && !demo && <ThermalView name={name}/>}
        </div>
        <aside className="garden-side"><ReadingCard day={data} demo={demo}/>
          <section className="garden-panel postcard-card"><GardenArt name="day"/><h2>Her day</h2><p>{moments[0] || "A little postcard from Sprout, in its own words."}</p>
            <a className="garden-btn secondary-btn" href="#day">Open postcard <GardenIcon name="arrow" size={16}/></a></section>
          <a href="#nudges" className="nudge-short"><span className="nudge-bell"><GardenIcon name="bell" size={20}/></span><span>Gentle nudges</span><GardenIcon name="chevron" size={16}/></a>
        </aside>
      </div>}
      <section className="garden-subpage" hidden={view!=="messages"} aria-label="Family postbox">
        <div className="sub-banner peach"><GardenArt name="letter"/><div><h2>Family postbox</h2><p>Notes sent here and through your linked Telegram chat arrive in the same postbox.</p></div></div>
        {!demo && view==="messages" && (data?.family?<Notes name={name}/>:<div className="garden-panel"><h2>Open your family postbox</h2><p>Enter the family code you used with the Telegram bot, or paste your invitation link.</p><FamilyAccessForm onOpened={()=>void load()}/></div>)}
        {!demo && data?.family && <section className="garden-panel"><h2>{photo?.startsWith("https://") && <span className="family-photo" style={{backgroundImage:`url(${JSON.stringify(photo)})`}}/>}Hellos from {name}</h2>
          {messages.length?messages.map(e=><blockquote key={e.id}>{String(e.detail.message)}<cite>Shared through Sprout</cite></blockquote>):<p>{name} can ask Sprout to pass on a message. Their next hello will appear here.</p>}</section>}
      </section>
      {view==="mood" && <MoodActivity key={routine || "all"} initialRoutine={routine} dry={dry} cold={cold} eventId={events[0]?.id ?? 0}/>}
      {view==="day" && <div className="garden-columns"><div className="garden-primary"><section className="day-letter"><GardenArt name="day"/><h2>Sprout’s postcard</h2>
        <p aria-live="polite">{insight || data?.summary?.message || "Ask Sprout what the latest clues from the windowsill might mean for the plant."}</p>
        <button className="garden-btn" onClick={ask} disabled={reading||!data}><GardenIcon name="spark" size={18}/>{reading?"Writing…":"Ask Sprout"}</button>{provider && <small className="source-name">{provider}</small>}</section>
        {family && <section className="garden-panel"><h2>Little moments</h2>{moments.length?<ul className="moment-list">{moments.map(m=><li key={m}><GardenIcon name="heart" size={16}/>{m}</li>)}</ul>:<p>The next shared moment will find a home here.</p>}</section>}</div><ReadingCard day={data} demo={demo}/></div>}
      {view==="nudges" && <div className="garden-subpage"><section className="sub-banner lilac"><span className="banner-bell"><GardenIcon name="bell" size={36}/></span><div><h2>A reason to reach out</h2><p>{nudge}</p></div></section>
        <a className="garden-btn compact" href={postboxHref}><GardenIcon name="mail" size={17}/>Open postbox</a></div>}
      {family && <DeviceNudges event={events[0]} demo={demo} visible={view==="nudges"} open={openNudges}/>}
      {demo && <details className="garden-demo"><summary>Rehearsal controls</summary><div>{demoActions.map(g=><button key={g} onClick={()=>{setSample(d=>move(d,g));setInsight("");}}>{g}</button>)}</div></details>}
      <footer className="garden-footer">Sprout is a companion. It cannot detect falls, illness or emergencies.</footer>
    </main>
    <nav className="mobile-nav" aria-label="Mobile navigation">{nav}</nav>
    <dialog className="garden-dialog" ref={linkInfo} onClick={e=>{if(e.target===e.currentTarget)linkInfo.current?.close();}}>
      <div><button className="dialog-close" aria-label="Close" onClick={()=>linkInfo.current?.close()}><GardenIcon name="close" size={18}/></button>
        <GardenArt name="letter"/><h2>Your private family link</h2><p>Each family member has a personal invitation. Opening it connects this browser to their Gran’s plant, so they can send a note and see the moments she shares.</p>
        <p>Use the same family code here and in your Telegram chat with Sprout.</p><a className="garden-btn" href={postboxHref} onClick={()=>linkInfo.current?.close()}>Open family postbox <GardenIcon name="arrow" size={16}/></a></div>
    </dialog>
  </div>;
}
