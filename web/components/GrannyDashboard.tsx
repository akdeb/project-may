"use client";
import { useEffect, useEffectEvent, useState } from "react";
import FamilyPage from "./FamilyPage";
import SproutScene from "./SproutScene";
import { clock, gestures, move, startDay, summary, todaysEvents, type Entry, type Gesture, type WindowDay } from "@/lib/demo-window";

const modes = ["Windowsill", "Messages", "Stats", "Alerts"] as const;
type Mode = typeof modes[number];
const marks = ["✿", "✉", "▥", "♢"];
const icons: Record<Entry["kind"],string> = { presence:"◉", quiet:"◷", morning:"☼", check:"✓", reminder:"◒", visit:"☀", watered:"◒", cold:"❄", warm:"☀", chat:"◌", family_message:"✉" };
const key = "gogo-granny.frontend.v1";
const alertEvent = (e: Entry) => ["family_message","cold","watered","quiet"].includes(e.kind);
const titleFor = (e: Entry) => e.kind === "quiet" ? "Morning check-in" : e.kind === "family_message" ? "A message from Lydia" : e.kind === "cold" ? "Cool room" : "Sprout was watered";

export default function GrannyDashboard() {
  const [day, setDay] = useState<WindowDay>(startDay);
  const [mode,setMode] = useState<Mode>("Windowsill");
  const [live,setLive] = useState(false);
  const [asked,setAsked] = useState(false);
  const [compose,setCompose] = useState<"Daily chat" | "Send hello" | null>(null);
  const [note,setNote] = useState("");
  const [cutoff,setCutoff] = useState("10:00");
  const [voice,setVoice] = useState(false);
  const [enabled,setEnabled] = useState(false);
  const [read,setRead] = useState(0);
  const [loaded,setLoaded] = useState(false);
  const [notice,setNotice] = useState("");
  useEffect(()=>{
    const hydrate = requestAnimationFrame(() => {
      try {
        const record = JSON.parse(localStorage.getItem(key) || "null");
        if (record && Array.isArray(record.day?.events) && record.day.events[0]?.id && Number.isFinite(record.day.moisture)) {
          setDay(record.day); if (/^(0[6-9]|1[01]):[0-5][0-9]$/.test(record.cutoff)) setCutoff(record.cutoff); setRead(record.read || 0);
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
    try { localStorage.setItem(key,JSON.stringify({day,read,enabled,cutoff})); } catch { /* Current visit stays usable. */ }
  },[day,read,enabled,cutoff,loaded]);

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
    const [hour, min] = cutoff.split(":").map(Number);
    const next=move(day,action,note,hour*60+min);
    if(next===day){setNotice("The morning alert has already been sent.");return;}
    setDay(next); setAsked(false); setCompose(null); setNote("");
    if(action==="Send hello")setMode("Messages");
    const entry=next.events[0];
    setNotice(entry.text);
    if (voice && entry.reply && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(entry.reply));
    }
    if(enabled && alertEvent(entry))void deviceAlert(titleFor(entry)).catch(()=>setNotice("Saved to Alerts. Device notification unavailable."));
  }
  function chooseAction(action: Gesture) {
    if (action === "Daily chat" || action === "Send hello") {
      setCompose(compose === action ? null : action);
      setNote("");
    } else {
      act(action);
    }
  }
  const today=todaysEvents(day);
  const inbox=day.events.filter(alertEvent);
  const unread=inbox.filter(e=>e.id>read).length;
  const messages=today.filter(e=>e.kind==="family_message");
  const chats=today.filter(e=>e.kind==="chat");
  const count=(kind: Entry["kind"])=>today.filter(e=>e.kind===kind).length;
  const thirsty=day.moisture<30;
  const deadline = Number(cutoff.slice(0,2))*60 + Number(cutoff.slice(3));
  const latestMinute = day.events[0].minute % 1440;
  const morningPending = today.some(e => e.kind === "morning") && !today.some(e => e.kind === "check" || e.kind === "quiet");
  const checkMorning = useEffectEvent(() => act("Check morning"));
  useEffect(() => {
    if (!loaded || live || !morningPending) return;
    const timer = window.setTimeout(() => checkMorning(), Math.max(0, deadline-latestMinute)*100);
    return () => window.clearTimeout(timer);
  }, [loaded, live, morningPending, deadline, latestMinute]);
  const lastMotion=today.find(e=>e.kind==="presence");
  const lastVisit=today.find(e=>e.kind==="visit");
  const latest=day.events[0];
  const mood=day.temp<16?"Cold":thirsty?"Thirsty":latest.kind==="quiet"?"Lonely":"Happy";
  if(live)return <><div className="gg-live"><button onClick={()=>setLive(false)}>← Demo windowsill</button></div><FamilyPage/></>;
  return <main className="gg">
    <header className="gg-bar"><div className="gg-brand"><span aria-hidden>✿</span> GoGo Granny</div><button className="gg-inbox" onClick={()=>setMode("Alerts")} aria-label={`Alerts, ${unread} unread`}>♢ <b>{unread}</b></button></header>
    <section className="gg-hero">
      <div className="gg-intro"><small>Lydia’s kitchen · {mood}</small><h1>Sprout<span>.</span></h1>
        <p aria-live="polite">{asked ? summary(day) : latest.reply ?? (day.temp<16 ? "It’s chilly by the window today." : thirsty ? "My leaves could use a little drink." : "That drink perked me right up.")}</p>
        <button className="gg-ask" onClick={()=>setAsked(!asked)}>{asked?"Back to Sprout":"Ask Sprout"} <span aria-hidden>↗</span></button>
      </div><div className="gg-window"><SproutScene dry={thirsty} cold={day.temp<16} eventId={day.events[0].id}/></div>
    </section>
    <section className="gg-demo"><div className="gg-source"><strong>Sprout demo · {clock(latest.minute)}</strong><button onClick={()=>setLive(true)}>View live plant →</button></div>
      <p>Sprout clips to Lydia’s plant. Try a sensor or a conversation to update her family’s view.</p><div className="gg-actions">{gestures.map(g=><button key={g} onClick={()=>chooseAction(g)}>{g}</button>)}</div>
      <label className="gg-voice"><input type="checkbox" checked={voice} onChange={e=>{
        if (!("speechSynthesis" in window)){setNotice("Speech is unavailable here. Sprout’s replies appear above.");return;}
        setVoice(e.target.checked); if(!e.target.checked) window.speechSynthesis.cancel();
      }}/> Speak Sprout’s demo replies aloud</label>
      {compose && <form onSubmit={e=>{e.preventDefault();act(compose);}}><label htmlFor="family-note">{compose==="Daily chat" ? "Morning, Lydia. How are you feeling today?" : "What would Lydia like to share?"}</label><textarea id="family-note" value={note} maxLength={500} placeholder={compose==="Daily chat" ? "I’ve been enjoying the new leaves." : "Sending you a little hello from the windowsill."} onChange={e=>setNote(e.target.value)} /><button className="gg-primary">{compose==="Daily chat" ? "Reply to Sprout" : "Share with family"}</button></form>}
    </section>
    <nav className="gg-nav" aria-label="Dashboard modes">{modes.map((m,i)=><button key={m} data-slot={i} aria-pressed={mode===m} onClick={()=>setMode(m)}><span aria-hidden>{marks[i]}</span>{m}</button>)}</nav>
    <section className="gg-content">
      {mode==="Windowsill" && <><h2>Family update</h2><p className="gg-family-update">{summary(day)}</p><div className="gg-metrics"><Metric label="Approaches" value={count("visit")}/><Metric label="Chats" value={chats.length}/><Metric label="Waterings" value={count("watered")}/></div>
        {messages[0] && <button className="gg-letter" onClick={()=>setMode("Messages")}><span>✉ &nbsp; Latest family note</span><strong>“{messages[0].text}”</strong><small>Read messages →</small></button>}
        <h3>Activity timeline</h3><ol className="gg-list">{today.map(e=><li key={e.id}><b aria-hidden>{icons[e.kind]}</b><span>{e.kind==="chat" ? "Lydia and Sprout had a chat." : e.text}</span><time>{clock(e.minute)}</time></li>)}</ol></>}
      {mode==="Messages" && <><h2>Family messages</h2>{messages.map(e=><blockquote key={e.id}><p>“{e.text}”</p><cite>Lydia · {clock(e.minute)}</cite></blockquote>)}{!messages.length && <p>No messages shared this morning.</p>}<h3>Conversation history</h3>{!chats.length && <p>No chats recorded this morning.</p>}{chats.map(e=><div className="gg-chat-time" key={e.id}>Lydia chatted with Sprout <time>{clock(e.minute)}</time></div>)}</>}
      {mode==="Stats" && <><h2>Plant & room stats</h2><div className="gg-metrics"><Metric label="Soil moisture" value={day.moisture} unit="%"/><Metric label="Room" value={day.temp} unit="°C"/><Metric label="Humidity" value={day.humidity} unit="%"/></div><h3>Sensor observations</h3><ul className="gg-list"><li><span>Soil probe</span><b>{thirsty?"Dry":day.moisture>75?"Very wet":"Moist"}</b></li><li><span>Room sensor</span><b>{day.temp<17?"Cool":"Comfortable"}</b></li><li><span>Kitchen motion · IR</span><b>{lastMotion ? clock(lastMotion.minute) : "None yet"}</b></li><li><span>Last approach · ultrasonic</span><b>{lastVisit ? clock(lastVisit.minute) : "None yet"}</b></li></ul></>}
      {mode==="Alerts" && <><h2>Family alerts</h2><section className="gg-check"><h3>Morning check-in</h3>
        <p>If Sprout is online and hasn’t noticed movement by the chosen time, leave the family a quiet check-in. In this rehearsal, one hour passes in six seconds. Run the check to skip ahead.</p>
        <label>Check the kitchen by <select value={cutoff} onChange={e=>setCutoff(e.target.value)}>{["07:00","08:00","09:00","10:00","11:00"].map(t=><option key={t}>{t}</option>)}</select></label>
        <div className="gg-actions"><button onClick={()=>act("Start morning")}>Start a new demo morning</button><button onClick={()=>act("Check morning")}>Run morning check</button></div></section><div className="gg-notify"><strong>Device notifications</strong><p>Receive sample morning, watering, cool-room and message alerts while the demo is open.</p><button className="gg-primary" onClick={toggleAlerts}>{enabled?"Turn off device alerts":"Enable device alerts"}</button></div><div className="gg-source"><h3>Inbox · {unread} unread</h3><button disabled={!unread} onClick={()=>setRead(inbox[0]?.id || 0)}>Mark all read</button></div><ol className="gg-list">{inbox.map(e=><li key={e.id}><b>{e.id>read?"●":"○"}</b><span><strong>{titleFor(e)}</strong><br/>{e.text}</span><time>{clock(e.minute)}</time></li>)}</ol></>}
    </section>
    <p className="gg-feedback" role="status">{notice}</p><footer>Sample day · Saved on this device. Sprout shares observations about the windowsill.</footer>
  </main>;
}
function Metric({label,value,unit=""}:{label:string;value:number;unit?:string}) {
  return <div><small>{label}</small><strong>{value}<em>{unit}</em></strong></div>;
}
