import { NextResponse } from "next/server";
import { openFamilySession, privateJson, sameSite } from "@/lib/family-session";

export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!req.headers.has("origin") || !sameSite(req)) return privateJson({error: "Origin mismatch."}, 403);
  const body = await req.json().catch(() => null);
  const response = NextResponse.json({opened: true});
  try {
    if (await openFamilySession(body?.code, url, response)) return response;
    return privateJson({error: "Family invitation not found."}, 404);
  } catch {
    return privateJson({error: "Postbox temporarily unavailable."}, 503);
  }
}
