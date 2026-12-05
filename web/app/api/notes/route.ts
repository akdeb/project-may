import { currentMember,privateJson,sameSite } from "@/lib/family-session";
import { listNotes,noteText,sendNote } from "@/lib/notes";
export async function GET(){
  const member=await currentMember();
  if(!member)return privateJson({error:"Open your private family link."},401);
  try{return privateJson({notes:await listNotes(member)});}catch{return privateJson({error:"Notes unavailable."},503);}
}
export async function POST(req:Request){
  if(!sameSite(req))return privateJson({error:"Origin mismatch."},403);
  const member=await currentMember();
  if(!member)return privateJson({error:"Open your private family link."},401);
  const payload=await req.json().catch(()=>null);
  const text=noteText(payload?.body);
  if(!text)return privateJson({error:"Write 1–280 characters."},400);
  try{return privateJson({note:await sendNote(member,text)},201);}catch{return privateJson({error:"Could not save note."},503);}
}
