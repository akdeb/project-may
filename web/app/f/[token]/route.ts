import { notFound } from "next/navigation";
import { NextResponse } from "next/server";
import { openFamilySession, privateJson } from "@/lib/family-session";

export async function GET(req: Request, {params}: {params: Promise<{token: string}>}) {
  const {token} = await params;
  const url = new URL("/", req.url);
  const redirect = NextResponse.redirect(url, 303);
  try {
    if (await openFamilySession(token, url, redirect)) return redirect;
  } catch {
    return privateJson({error: "Sprout is temporarily unavailable."}, 503);
  }
  notFound();
}
