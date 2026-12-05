import { currentMember,privateJson,sameSite } from "@/lib/family-session";
import { getToday } from "@/lib/day";
import { writeSummary } from "@/lib/summary";
import { db } from "@/lib/supabase";
// Coalesce public plant-only requests within a deployment instance; never cache family text here.
let publicPostcard: {until:number; result:ReturnType<typeof writeSummary>} | undefined;
export async function POST(req:Request){
  if(!sameSite(req))return privateJson({error:"Origin mismatch."},403);
  try{
    const member=await currentMember();
    if(!member){
      if(!publicPostcard || Date.now()>=publicPostcard.until){
        const result=getToday().then(day=>writeSummary({...day,counts:{watered:0,visits:0,chats:0,cold:0,messages:0}}));
        publicPostcard={until:Date.now()+60000,result};
        result.catch(()=>{if(publicPostcard?.result===result)publicPostcard=undefined;});
      }
      return privateJson(await publicPostcard.result);
    }
    const today=await getToday(member.device_id);
    const result=await writeSummary(today);
    const {error}=await db().from("summaries").insert({device_id:member.device_id,day:today.day,message:result.message});
    if(error)throw error;
    return privateJson(result);
  }catch{return privateJson({error:"Postcard unavailable."},503);}
}
