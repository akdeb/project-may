"use client";
import {useEffect, useRef, useState} from "react";
import type {SproutEvent} from "@/lib/supabase";

export default function DeviceNudges({event, demo, visible, open}: {
  event?: SproutEvent; demo: boolean; visible: boolean; open:()=>void;
}) {
  const [enabled,setEnabled]=useState(false);
  const [status,setStatus]=useState("");
  const latest=useRef<number | undefined>(undefined);
  useEffect(()=>{
    const show=(e:MessageEvent)=>{if(e.data?.type==="open-granny-alerts")open();};
    navigator.serviceWorker?.addEventListener("message",show);
    return ()=>navigator.serviceWorker?.removeEventListener("message",show);
  },[open]);
  useEffect(()=>{
    const previous=latest.current;
    latest.current=event?.id;
    if(!event || previous===undefined || event.id<=previous || !enabled)return;
    if(!["quiet","family_message","cold","hot","thirsty"].includes(event.kind))return;
    void navigator.serviceWorker.ready.then(worker=>worker.showNotification(demo?"GoGo Granny · Demo":"GoGo Granny",{
      body:"Sprout has a little update for the family.",tag:"sprout-nudge",data:{demo}
    })).catch(()=>setStatus("Open Nudges for updates on this device."));
  },[enabled,event,demo]);
  async function toggle(){
    if(enabled){setEnabled(false);setStatus("");return;}
    if(!("Notification" in window) || !navigator.serviceWorker){
      setStatus("This browser can show nudges here on the page.");return;
    }
    try{
      if(await Notification.requestPermission()!=="granted"){setStatus("Device notifications are off.");return;}
      await navigator.serviceWorker.register("/granny-alerts.js");
      setEnabled(true);setStatus("On while this page is open.");
    }catch{setStatus("This browser can show nudges here on the page.");}
  }
  return visible?<div className="gg-notify"><button aria-pressed={enabled} onClick={toggle}>{enabled?"Turn off device nudges":"Enable device nudges"}</button><small role="status">{status}</small></div>:null;
}
