import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { db } from "./supabase";
import type { Member } from "./notes";
export const cookieName="sprout_family";
export const lifetime=7*24*3600;
function signature(member:Member,expires:number,token:string){
  return createHmac("sha256",process.env.SUPABASE_SERVICE_ROLE_KEY!).update(JSON.stringify(["family-v1",member.id,member.device_id,expires,token])).digest("base64url");
}
export function ticket(member:Member,token:string){
  const expires=Math.floor(Date.now()/1000)+lifetime;
  return [member.id,expires,signature(member,expires,token)].join(".");
}
// The browser receives only a signed session. The invitation stays out of the response.
export async function openFamilySession(code: unknown, url: URL, res: NextResponse): Promise<boolean> {
  if (typeof code !== "string" || !/^[a-f0-9]{32}$/i.test(code)) return false;
  const token = code.toLowerCase();
  const {data, error} = await db().from("family_members")
    .select("id,device_id").eq("access_token", token).maybeSingle();
  if (error) throw error;
  if (!data) return false;

  res.cookies.set(cookieName, ticket(data, token), {
    httpOnly: true, secure: url.protocol === "https:", sameSite: "lax", path: "/", maxAge: lifetime,
  });
  res.headers.set("Cache-Control", "private, no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return true;
}
export async function currentMember():Promise<Member|null>{
  const value=(await cookies()).get(cookieName)?.value;
  if(!value)return null;
  const m=/^([0-9a-f-]{36})\.(\d{10})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if(!m||Number(m[2])<=Date.now()/1000)return null;
  const {data,error}=await db().from("family_members").select("id,device_id,access_token").eq("id",m[1]).maybeSingle();
  if(error)throw error;
  if(!data || !timingSafeEqual(Buffer.from(m[3]),Buffer.from(signature(data,Number(m[2]),data.access_token))))return null;
  return {id:data.id,device_id:data.device_id};
}
export function privateJson(value:unknown,status=200){
  return Response.json(value,{status,headers:{"Cache-Control":"private, no-store","Vary":"Cookie"}});
}
export function sameSite(req:Request){
  const origin=req.headers.get("origin");
  if (!origin) return true;
  const url = new URL(req.url);
  // A custom Next server can use an internal request URL. Host still identifies
  // the browser-facing authority and cannot be overridden by a cross-origin form.
  const host = req.headers.get("host");
  return origin === url.origin || (!!host && origin === url.protocol + "//" + host);
}
