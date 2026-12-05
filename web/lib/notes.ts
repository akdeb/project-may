import { db } from "./supabase";
export type Member = {id:string; device_id:string};
export type FamilyNote = {id:string; body:string; created_at:string; delivered_at:string|null};
export async function listNotes(member:Member):Promise<FamilyNote[]> {
  const {data,error}=await db().from("notes").select("id,body,created_at,delivered_at").eq("device_id",member.device_id).eq("family_member_id",member.id).order("created_at",{ascending:false}).limit(10);
  if(error)throw error;
  return data ?? [];
}
export function noteText(value:unknown) {
  if(typeof value!=="string")return null;
  const body=value.trim();
  return body && Array.from(body).length<=280 ? body : null;
}
export async function sendNote(member:Member,body:string) {
  const {data,error}=await db().from("notes").insert({device_id:member.device_id,family_member_id:member.id,body}).select("id,body,created_at,delivered_at").single();
  if(error)throw error;
  return data;
}
