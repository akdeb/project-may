# AGENTS.md

Guidance for coding agents (and humans) working on **Sprout**. It's a talking plant that keeps an older person company and
quietly lets their family know they're up and about. We're building it at a hackathon: keep changes small, working and demoable.

Read `README.md` for the pitch and architecture. This file covers how to work on the code.

## Ground rules

- **Never write that Sprout detects falls, illness, health problems or emergencies.** This applies to code, prompts, UI copy and docs.
  Sprout reports what it noticed: "hasn't seen her since this morning". The voice prompt
  (`voice-server/models/pipeline/tools/sprout.ts`), the summary prompt (`web/lib/summary.ts`) and the page footer all enforce this. Keep it that way.
- No cameras, no wearables. That's the point of the product.
- Each top-level directory has one job. Stay inside the one your task is about. If you need to change a **contract** (below), update every side and say so.
- Secrets never go in git: `firmware/src/sprout/secrets.h`, `voice-server/.env` and `web/.env.local` are gitignored. Only their `*.example*` files are committed.
- The service-role key is server-side only: voice-server, and web route handlers and `lib/`. Never use it in a client component or with `NEXT_PUBLIC_`.

## Directory ownership

| Dir | Owns | Verify before you say it works |
|---|---|---|
| `firmware/` | Sensors, mood/events, OLED face, voice chat lifecycle | `cd firmware && pio run -e sprout` builds. Hardware behaviour needs the serial log |
| `voice-server/` | Device auth, voice providers, Sprout persona + tools | `cd voice-server && deno task check` |
| `supabase/` | Schema, RLS, `sprout_ingest` RPC, seed | `supabase db reset` applies cleanly |
| `web/` | Family page, daily summary | `cd web && npx tsc --noEmit && npm run lint && npm run build` |
| `docs/` | Wiring, demo script | |

`firmware/` and `voice-server/` are forks of ElatoAI (`firmware-arduino/`, `server/deno/`). Put Sprout code in
`firmware/src/sprout/` and `voice-server/models/pipeline/tools/sprout.ts` + `supabase.ts`. Touch the ElatoAI files only through
small `#ifdef SPROUT` hooks (firmware) or the provider switch (server). Refactoring the ElatoAI parts is not worth the risk today.

## Contracts (change both sides together)

**Event kinds** (`events.kind`). The firmware emits them, the family page renders them, and the voice server reacts to them:
`watered` `{from,to}`, `overwatered`, `thirsty` `{moisture}`, `visit` `{distance_cm,pir}`, `cold` `{temp_c}`, `hot` `{temp_c}`,
`quiet` `{hours}`, `boot`. The voice server writes `chat` and `family_message` `{message}`.
To add one, update `SproutMood.cpp` (emit), `web/components/FamilyPage.tsx` (`EVENT_LABEL`, `EVENT_ICON`) and
`sprout.ts` (`EVENT_LINES`) if Sprout should say something.

**Face names:** `happy thirsty shocked love sleepy annoyed cold hot lonely`. They're used in `SproutFace.cpp` (`parseFace`),
`SproutMood.cpp` (`moodName`) and `sprout.ts` (`FACES`).

**Device → Supabase:** `POST {SUPABASE_URL}/rest/v1/rpc/sprout_ingest` with the anon key and
`{p_device_key, p_reading: {moisture,temp_c,humidity,distance_cm,presence,light} | null, p_events: [{kind, detail}]}`.

**Device ↔ voice server (WebSocket):** `Authorization: Bearer <device_key>`. Text frames from the device:
`{"type":"sensor",...}` (1 Hz), `{"type":"event","kind","detail"}`, `{"type":"instruction","msg":"INTERRUPT"|"END_SESSION"}`.
Server → device: `{"type":"server","msg":"FACE","face","hold_ms"}`, `TRANSCRIPT.USER|AGENT {text}`,
`RESPONSE.CREATED|COMPLETE`, `SESSION.END`. Audio: 16 kHz PCM16 up, Opus 24 kHz down.

**Database:** `supabase/migrations/`. Add a new migration file; don't edit the applied one once teammates have run it.
`voice-server/supabase.ts` (`SproutDevice`) and `web/lib/supabase.ts` (types) mirror the columns.

## Gotchas

- **Firmware I2C:** the OLED shares the bus (SDA 11 / SCL 10) with the audio codecs and the amp's TCA9555. Don't call `Wire.begin`
  with different pins. `SproutFace.cpp` already handles bus recovery.
- **Firmware tasks:** `sproutNetworkTick()` runs inside ElatoAI's `networkTask` with `wsMutex` held. Only call `webSocket.*` there.
  Other tasks set flags (`sproutStartVoice` / `sproutEndVoice`). Never block in it: HTTP calls belong in `SproutTelemetry`'s task.
- **Analog pins:** use ADC1 (GPIO1-10) only; ADC2 doesn't work while WiFi is on. HC-SR04 ECHO is 5 V, so it needs a divider.
- **Heap:** the build has no PSRAM. TLS (Supabase cloud, a deployed voice server) and Opus at the same time can run short.
  If the board is an N16R8, enable PSRAM in `platformio.ini` (the comment there shows how).
- **Voice providers:** Sprout's tools only exist in `deepgram` and `pipeline`. `openai` / `gemini` run as plain chat. Porting `createSprout`
  into `models/realtime/openai.ts` is a good TODO.
- **Next.js 16:** read `web/AGENTS.md` and `web/node_modules/next/dist/docs/` before touching routing or caching. `cacheComponents`
  is on, so dynamic route handlers call `await connection()`.
- **Summary LLM:** `web/lib/summary.ts` uses the Anthropic SDK with `claude-opus-5-5` at low effort, plus server-side refusal fallback.
  Without `ANTHROPIC_API_KEY`, a template is used, so the demo still works.
- **Local ports:** Supabase uses 54321-54324. If another local Supabase project is running, stop it or change the ports in `supabase/config.toml`.
- **The board can't reach `127.0.0.1`:** in `secrets.h`, use the laptop's LAN IP.

## Open TODOs (good first tasks)

- Leaf servo on GPIO3: perk up on `watered`, droop when thirsty (`PIN_SERVO`, needs ESP32Servo or LEDC).
- Mood LED on the RGB LED when idle (ElatoAI's `LEDHandler` owns it today).
- Sprout tools for the `openai` / `gemini` providers.
- Evening Vercel cron → `POST /api/summary`.
- A passcode or auth on the family page (right now anyone with the URL can see it).
- A family → Gran message path (Sprout reads a note from the family aloud at the next chat).
