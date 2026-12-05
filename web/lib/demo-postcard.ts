import type { Today } from "./day";
import { todaysEvents, type WindowDay } from "./demo-window";

// Rehearsal prompts are local UI actions. Only database event kinds enter the family view.
export function demoPostcard(day: WindowDay): Today {
  const stamp = (minute:number) => new Date(Date.UTC(2026,11,5,0,minute)).toISOString();
  const entries = todaysEvents(day);
  const events = entries.filter(e=>["visit","watered","cold","warm","chat","family_message","quiet"].includes(e.kind))
    .map(e=>({id:e.id,kind:e.kind==="warm"?"hot":e.kind,created_at:stamp(e.minute),detail:e.kind==="family_message"?{message:e.text}:{}}));
  const date=stamp(entries[0].minute);
  const count=(kind:string)=>events.filter(e=>e.kind===kind).length;
  return {
    device:{id:"demo",plant_name:"Sprout",owner_name:"Gran",family_name:"family",timezone:"Europe/London",last_seen_at:date},
    profile:{preferred_name:"Lydia",photo_url:null,checkin_cutoff:"10:00"},day:date.slice(0,10),
    firstMoment:events.filter(e=>e.kind==="visit").at(-1)?.created_at ?? date,
    latest:{created_at:date,moisture:day.moisture,temp_c:day.temp,humidity:day.humidity,distance_cm:null,presence:null,light:null},
    events,counts:{watered:count("watered"),visits:count("visit"),chats:count("chat"),cold:count("cold"),messages:count("family_message")},summary:null
  };
}
