import { currentMember,privateJson } from "@/lib/family-session";
import { getToday } from "@/lib/day";
export async function GET(){
  try{
    const member=await currentMember();
    const day=await getToday(member?.device_id);
    if(member)return privateJson({...day,family:true});
    // Public visitors see the plant only. Messages, the profile and family moments require a link.
    return privateJson({...day,family:false,profile:null,firstMoment:null,events:[],summary:null,
      device:{...day.device,id:"",owner_name:"Gran",family_name:null,last_seen_at:null},
      latest:day.latest?{...day.latest,presence:null,distance_cm:null}:null,
      counts:{watered:0,chats:0,visits:0,cold:0,messages:0}});
  }catch{return privateJson({error:"Family update unavailable."},503);}
}
