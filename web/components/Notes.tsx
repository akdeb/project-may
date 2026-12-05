"use client";
import { useEffect, useState } from "react";
import type { FamilyNote } from "@/lib/notes";
export default function Notes({name,demo}:{name:string;demo:boolean}) {
  const [notes,setNotes]=useState<FamilyNote[]>([]);
  const [text,setText]=useState("");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(demo)return;
    const controller=new AbortController();
    async function read(){
      try {
        const res=await fetch("/api/notes",{cache:"no-store",signal:controller.signal});
        if(!res.ok)throw Error();
        const result=await res.json();
        if(!controller.signal.aborted)setNotes(result.notes);
      }catch{if(!controller.signal.aborted)setStatus("Your notes couldn’t be refreshed.");}
    }
    void read();const id=setInterval(read,10000);
    return ()=>{controller.abort();clearInterval(id);};
  },[demo]);
  async function submit(e:React.FormEvent){
    e.preventDefault();const body=text.trim();
    if(!body||Array.from(body).length>280||busy)return;
    setBusy(true);
    try {
      if(demo)setNotes(n=>[{id:crypto.randomUUID(),body,created_at:new Date().toISOString(),delivered_at:null},...n]);
      else {
        const res=await fetch("/api/notes",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({body})});
        if(!res.ok)throw Error();
        const result=await res.json();
        setNotes(n=>[result.note,...n.filter(old=>old.id!==result.note.id)].slice(0,10));
      }
      setText("");setStatus(demo?"Demo note saved for this visit.":`Sprout will read this to ${name} at their next chat.`);
    }catch{setStatus("Your note couldn’t be sent. Please try again.");}
    finally{setBusy(false);}
  }
  return <div className="note-box"><form onSubmit={submit}><label htmlFor="note-body">Send {name} a note</label>
    <textarea id="note-body" rows={2} placeholder="A little hello from home…" value={text} onChange={e=>setText(Array.from(e.target.value).slice(0,280).join(""))}/>
    <div><small>{Array.from(text).length}/280</small><button className="gg-primary" disabled={busy||!text.trim()}>{busy?"Sending…":demo?"Try a demo note":"Send note"}</button></div></form>
    <p role="status">{status}</p>{notes.map(n=><blockquote key={n.id}><p>{n.body}</p><cite>{n.delivered_at?`Sprout read it to ${name} ✓`:`Waiting for ${name}`}</cite></blockquote>)}</div>;
}
