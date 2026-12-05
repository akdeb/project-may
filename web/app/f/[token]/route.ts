import { notFound } from "next/navigation";
import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { ticket,cookieName,lifetime } from "@/lib/family-session";
export async function GET(req:Request,{params}:{params:Promise<{token:string}>}){
  const {token}=await params;
  if(!/^[0-9a-f]{32}$/.test(token))notFound();
  const {data,error}=await db().from("family_members").select("id,device_id").eq("access_token",token).maybeSingle();
  if(error)return new Response("Sprout is temporarily unavailable.",{status:503});
  if(!data)notFound();
  const url=new URL("/",req.url);
  const res=NextResponse.redirect(url,303);
  res.headers.set("Referrer-Policy","no-referrer");
  res.headers.set("Cache-Control","private, no-store");
  res.cookies.set(cookieName,ticket(data,token),{httpOnly:true,secure:url.protocol==="https:",sameSite:"lax",path:"/",maxAge:lifetime});
  return res;
}
