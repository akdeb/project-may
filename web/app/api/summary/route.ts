import { currentMember,privateJson,sameSite } from "@/lib/family-session";
import { getToday } from "@/lib/day";
import { writeSummary } from "@/lib/summary";
import { db } from "@/lib/supabase";
export async function POST(req:Request){
  if(!sameSite(req))return privateJson({error:"Origin mismatch."},403);
  try{
    const member=await currentMember();
    if(!member)return privateJson({error:"Open your private family link."},401);
    const today=await getToday(member.device_id);
    const result=await writeSummary(today);
    const {error}=await db().from("summaries").insert({device_id:member.device_id,day:today.day,message:result.message});
    if(error)throw error;
    return privateJson(result);
  }catch{return privateJson({error:"Postcard unavailable."},503);}
}
