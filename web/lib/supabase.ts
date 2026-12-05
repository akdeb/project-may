// Server-only Supabase client (service role). Never import this from a client component:
// the service-role key bypasses RLS. Tables: supabase/migrations/*_sprout_schema.sql
import { createClient } from "@supabase/supabase-js";

export function db() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see web/.env.example)");
  return createClient(url, key, { auth: { persistSession: false } });
}

export type Device = {
  id: string;
  plant_name: string;
  owner_name: string;
  family_name: string | null;
  timezone: string;
  last_seen_at: string | null;
};

export type Reading = {
  created_at: string;
  moisture: number | null;
  temp_c: number | null;
  humidity: number | null;
  distance_cm: number | null;
  presence: boolean | null;
  light: number | null;
};

export type SproutEvent = {
  id: number;
  created_at: string;
  kind: string;
  detail: Record<string, unknown>;
};

export type Summary = { day: string; message: string; created_at: string };
