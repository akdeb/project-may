"use client";
import { useEffect, useState } from "react";
import FamilyPage from "./FamilyPage";
import SproutScene from "./SproutScene";
import { clock, gestures, move, startDay, summary, type Entry, type Gesture, type WindowDay } from "@/lib/demo-window";

const modes = ["Windowsill", "Messages", "Stats", "Alerts"] as const;
type Mode = typeof modes[number];
const marks = ["✿", "✉", "▥", "♢"];
const icons: Record<Entry["kind"],string> = { visit:"☀", watered:"◒", cold:"❄", warm:"☀", chat:"◌", family_message:"✉" };
const key = "gogo-granny.frontend.v1";
const alertEvent = (e: Entry) => ["family_message","cold","watered"].includes(e.kind);
const titleFor = (e: Entry) => e.kind === "family_message" ? "A message from Gran" : e.kind === "cold" ? "Cool room" : "Sprout was watered";

export default function GrannyDashboard() {
  const [day, setDay] = useState<WindowDay>(startDay);
  const [mode,setMode] = useState<Mode>("Windowsill");
  const [live,setLive] = useState(false);
  const [asked,setAsked] = useState(false);
  const [compose,setCompose] = useState(false);
  const [note,setNote] = useState("");
  const [enabled,setEnabled] = useState(false);
  const [read,setRead] = useState(0);
  const [loaded,setLoaded] = useState(false);
  const [notice,setNotice] = useState("");
  useEffect(()=>{
    const hydrate = requestAnimationFrame(() => {
      try {
        const record = JSON.parse(localStorage.getItem(key) || "null");
        if (record && Array.isArray(record.day?.events) && record.day.events[0]?.id && Number.isFinite(record.day.moisture)) {
          setDay(record.day); setRead(record.read || 0);
          setEnabled(record.enabled === true && "Notification" in window && Notification.permission==="granted");
        }
      } catch { /* Browser storage may be unavailable. */ }
      setLoaded(true);
      if(new URLSearchParams(location.search).get("view")==="alerts") setMode("Alerts");
    });
    const openAlerts = (e: MessageEvent) => { if(e.data?.type==="open-granny-alerts") {setLive(false);setMode("Alerts");} };
    navigator.serviceWorker?.addEventListener("message",openAlerts);
    return ()=>{ cancelAnimationFrame(hydrate); navigator.serviceWorker?.removeEventListener("message",openAlerts); };
  },[]);
  useEffect(()=>{
    if (!loaded) return;
    try { localStorage.setItem(key,JSON.stringify({day,read,enabled})); } catch { /* Current visit stays usable. */ }
  },[day,read,enabled,loaded]);

  async function deviceAlert(body: string) {
    const registration = await navigator.serviceWorker.register("/granny-alerts.js");
    const worker = registration.active ? registration : await navigator.serviceWorker.ready;
    await worker.showNotification("GoGo Granny · Demo",{body,tag:"granny-demo"});
  }
  async function toggleAlerts() {
    if(enabled){setEnabled(false);setNotice("Device alerts turned off.");return;}
    if(!("Notification" in window) || !navigator.serviceWorker || !window.isSecureContext) {
      setNotice("This browser supports the in-app alert inbox only.");return;
    }
    try {
      if(await Notification.requestPermission()!=="granted"){setNotice("Device notifications are off. Sample alerts still appear here.");return;}
      await deviceAlert("Sample device notifications are on.");setEnabled(true);setNotice("Test notification sent.");
    } catch {setNotice("Device notification unavailable. Sample alerts still appear here.");}
  }
  function act(action: Gesture) {
    const next=move(day,action,note);
    setDay(next); setAsked(false); setCompose(false); setNote("");
    if(action==="Send hello")setMode("Messages");
    const entry=next.events[0];
    setNotice(entry.text);
    if(enabled && alertEvent(entry))void deviceAlert(titleFor(entry)).catch(()=>setNotice("Saved to Alerts. Device notification unavailable."));
  }
  const inbox=day.events.filter(alertEvent);
  const unread=inbox.filter(e=>e.id>read).length;
  const messages=day.events.filter(e=>e.kind==="family_message");
  const chats=day.events.filter(e=>e.kind==="chat");
  const count=(kind: Entry["kind"])=>day.events.filter(e=>e.kind===kind).length;
  const thirsty=day.moisture<30;
  if(live)return <><div className="gg-live"><button onClick={()=>setLive(false)}>← Demo windowsill</button></div><FamilyPage/></>;
  return <main className="gg">
    <header className="gg-bar"><div className="gg-brand"><span aria-hidden>✿</span> GoGo Granny</div><button className="gg-inbox" onClick={()=>setMode("Alerts")} aria-label={`Alerts, ${unread} unread`}>♢ <b>{unread}</b></button></header>
    <section className="gg-hero">
      <div className="gg-intro"><small>Gran’s windowsill</small><h1>Sprout<span>.</span></h1>
        <p aria-live="polite">{asked ? summary(day) : day.temp<17 ? "It’s chilly by the window today." : thirsty ? "My leaves could use a little drink." : "That drink perked me right up."}</p>
        <button className="gg-ask" onClick={()=>setAsked(!asked)}>{asked?"Back to Sprout":"Ask Sprout"} <span aria-hidden>↗</span></button>
      </div><div className="gg-window"><SproutScene dry={thirsty} cold={day.temp<17} eventId={day.events[0].id}/></div>
    </section>
    <section className="gg-demo"><div className="gg-source"><strong>Demo windowsill</strong><button onClick={()=>setLive(true)}>View live plant →</button></div>
      <p>Try a sample event to see what the family sees.</p><div className="gg-actions">{gestures.map(g=><button key={g} onClick={()=>g==="Send hello"?setCompose(!compose):act(g)}>{g}</button>)}</div>
      {compose && <form onSubmit={e=>{e.preventDefault();act("Send hello");}}><label htmlFor="family-note">Gran’s demo message</label><textarea id="family-note" value={note} maxLength={500} placeholder="Sending you a little hello from the windowsill." onChange={e=>setNote(e.target.value)} /><button className="gg-primary">Share with family</button></form>}
    </section>
    <nav className="gg-nav" aria-label="Dashboard modes">{modes.map((m,i)=><button key={m} data-slot={i} aria-pressed={mode===m} onClick={()=>setMode(m)}><span aria-hidden>{marks[i]}</span>{m}</button>)}</nav>
    <section className="gg-content">
      {mode==="Windowsill" && <><h2>On the windowsill</h2><div className="gg-metrics"><Metric label="Visits" value={count("visit")}/><Metric label="Chats" value={chats.length}/><Metric label="Waterings" value={count("watered")}/></div>
        {messages[0] && <button className="gg-letter" onClick={()=>setMode("Messages")}><span>✉ &nbsp; Latest family note</span><strong>“{messages[0].text}”</strong><small>Read messages →</small></button>}
        <h3>Activity timeline</h3><ol className="gg-list">{day.events.map(e=><li key={e.id}><b aria-hidden>{icons[e.kind]}</b><span>{e.text}</span><time>{clock(e.minute)}</time></li>)}</ol></>}
      {mode==="Messages" && <><h2>Family messages</h2>{messages.map(e=><blockquote key={e.id}><p>“{e.text}”</p><cite>Gran · {clock(e.minute)}</cite></blockquote>)}<h3>Conversation history</h3>{chats.map(e=><details key={e.id}><summary>Chat with Sprout · {clock(e.minute)}</summary><p><b>Gran</b> {e.text}</p><p><b>Sprout</b> {e.reply}</p></details>)}</>}
      {mode==="Stats" && <><h2>Plant & room stats</h2><div className="gg-metrics"><Metric label="Soil moisture" value={day.moisture} unit="%"/><Metric label="Room" value={day.temp} unit="°C"/><Metric label="Humidity" value={day.humidity} unit="%"/></div><h3>Sensor observations</h3><ul className="gg-list"><li><span>Soil probe</span><b>{thirsty?"Dry":day.moisture>75?"Very wet":"Moist"}</b></li><li><span>Room sensor</span><b>{day.temp<17?"Cool":"Comfortable"}</b></li><li><span>Last visit</span><b>{clock(day.events.find(e=>e.kind==="visit")!.minute)}</b></li></ul></>}
      {mode==="Alerts" && <><h2>Family alerts</h2><div className="gg-notify"><strong>Device notifications</strong><p>Receive sample watering, cool-room and family-message alerts while the demo is open.</p><button className="gg-primary" onClick={toggleAlerts}>{enabled?"Turn off device alerts":"Enable device alerts"}</button></div><div className="gg-source"><h3>Inbox · {unread} unread</h3><button disabled={!unread} onClick={()=>setRead(inbox[0]?.id || 0)}>Mark all read</button></div><ol className="gg-list">{inbox.map(e=><li key={e.id}><b>{e.id>read?"●":"○"}</b><span><strong>{titleFor(e)}</strong><br/>{e.text}</span><time>{clock(e.minute)}</time></li>)}</ol></>}
    </section>
    <p className="gg-feedback" role="status">{notice}</p><footer>Sample day · Saved on this device. Sprout shares observations about the windowsill.</footer>
  </main>;
}
function Metric({label,value,unit=""}:{label:string;value:number;unit?:string}) {
  return <div><small>{label}</small><strong>{value}<em>{unit}</em></strong></div>;
}
