#pragma once
// Copy to secrets.h (gitignored) and fill in.  cp secrets.example.h secrets.h
//
// WiFi: either fill these in (the board joins this network first), or leave them empty and set it
// from your phone: when no known network is around, the board makes a hotspot "SPROUT" with a setup page.
#define SPROUT_WIFI_SSID ""  // must be 2.4 GHz. At Encode, "Encode Club" is NOT visible to the board: use a phone hotspot
                                //  (iPhone: turn on Maximize Compatibility) or Encode IoT if you have its password
#define SPROUT_WIFI_PASS ""

// Supabase: Project Settings -> API. The anon key is safe on the device: it can only call
// the sprout_ingest RPC (RLS blocks everything else).
// Local dev: "http://<your-mac-ip>:54321" (supabase start). Cloud: "https://<ref>.supabase.co"
#define SUPABASE_URL      "http://192.168.1.6:54321"
#define SUPABASE_ANON_KEY "<anon key>"

// This plant's row in `devices` (column device_key). The seed has "dev-sprout-key".
#define SPROUT_DEVICE_KEY "dev-sprout-key"

// Voice server (voice-server/). Local: your Mac's IP and 8020, no TLS.
// Deployed (Railway/Fly/...): its hostname, port 443, VOICE_TLS 1.
#define VOICE_HOST "192.168.1.6"
#define VOICE_PORT 8020
#define VOICE_TLS  0
