# AGENTS.md

Guidance for coding agents (and humans) working on **Sprout**. It's a talking plant that keeps an older person company and
quietly lets their family know they're up and about. We're building it at a hackathon: keep changes small, working and demoable.

Read `README.md` for the pitch and architecture. This file covers how to work on the code.

## Ground rules

- **Never write that Sprout detects falls, illness, health problems or emergencies.** This applies to code, prompts, UI copy and docs.
  Sprout reports what it noticed: "hasn't seen her since this morning". The voice prompt (`server/app/sprout.py`),
  the summary prompt (`web/lib/summary.ts`) and the page footers enforce this. Keep it that way.
- No cameras and no wearables. The thermal camera is 8x8 pixels of heat, not a picture. That's the point of the product.
- Each top-level directory has one job. Stay inside the one your task is about. If you change a **contract** (below), update every side and say so.
- Secrets stay out of git: `firmware/src/sprout/secrets.h`, `server/.env` and `web/.env.local` are gitignored.
  The one exception: the makerspace WiFi is deliberately written into `secrets.example.h`.
- The Supabase service-role key is server-side only: `server/`, and `web` route handlers and `lib/`. Never use it in a client
  component or with `NEXT_PUBLIC_`.

## What runs where

| Piece | Where | Address |
|---|---|---|
| `server/` (FastAPI) | **Railway**: project `sprout`, service `sprout-server`, workspace "Deb's Projects" | `wss://sprout-server-production-e797753c.up.railway.app` (health: `/health`) |
| Database | **Supabase cloud** (a teammate's project) | `https://ozljellkhsvtzgrhopyi.supabase.co` |
| `web/` (Next.js) | Vercel (root directory `web/`) | |
| `firmware/` | the plant (ESP32-S3, elato-voice-cam v1 board) | |

Inside the server: **Gemini Live** (`gemini-3.8-live`, API version `v1beta`) is the voice *and* picks the leaf moves itself
(its `do_move` tool). There's no Deno, NeuDecide or local model. OpenAI only writes the daily family summary in `web/`.

## Directory ownership

| Dir | Owns | Verify before you say it works |
|---|---|---|
| `firmware/` | Sensors, mood/events, OLED face, leaf servo, voice chat lifecycle | `cd firmware && pio run -e sprout` builds. Hardware behaviour needs the serial log |
| `server/` | Device auth, Gemini Live chats, Sprout persona + tools (incl. `do_move`) | `cd server && uv run python -c "import main"`, then `/health` |
| `supabase/` | Schema, RLS, `sprout_ingest` RPC, seed | `supabase db reset` applies cleanly (local) |
| `web/` | Family pages, daily summary | `cd web && npx tsc --noEmit && npm run lint && npm run build` |
| `docs/` | Wiring, demo script | |

`firmware/` is a fork of ElatoAI's `firmware-arduino`. Put Sprout code in `firmware/src/sprout/` and touch the ElatoAI
files only through small `#ifdef SPROUT` hooks (`main.cpp`, `Audio.cpp`, `Config.cpp`). `server/` borrows from
`elato-pyserver`: the Opus packetizer and the Gemini 3.8 receive loop.

## Hardware (current build)

| Part | Pin | Notes |
|---|---|---|
| Leaf servos | IO3 + IO4 | Header 3V3, as on the robot. ESP-IDF LEDC driver (`driver/ledc.h`), exactly the bench test that moved them: timer 0, 50 Hz, 14-bit, channels 0/1, signal held on. The RGB LED's `analogWrite()` takes channels 7/6/5 (timers 3/2): don't use those |
| DHT22 (temp + humidity) | off | IO4 went to the second servo (`PIN_DHT = -1`) |
| Soil moisture module | A0 → IO5, D0 → IO7 | A0 = moisture % (`SOIL_DRY_RAW` / `SOIL_WET_RAW` in `SproutConfig.h`), D0 = wet past the knob's threshold. Sent to Supabase and to Gemini (`moisture`, `wet`) |
| HC-SR04 ultrasonic | off | its pins went to the soil sensor |
| AMG8833 thermal camera | IO8 / IO9 (Wire1) | Same as the robot build. Gives presence and makes the eyes follow the person |
| OLED SSD1306 | I2C SDA 11 / SCL 10 | Shared with the audio codecs |
| PIR, LDR | not fitted | `-1` in `SproutConfig.h` |

The board has 8 MB OPI PSRAM, and it's enabled in the `sprout` env. It's needed for two TLS links plus Opus.

## Contracts (change both sides together)

**Leaf moves:** `wave cheer dance shrug bow peekaboo facepalm drumroll sixseven nod shiver droop perk stop` (the robot's set).
Defined in `firmware/src/sprout/SproutServo.cpp` (`ANIMS`) and `server/app/sprout.py` (`ACTIONS`). Gemini calls `do_move`.
The button always waves.

**The OLED is always two expressive eyes** (like the robot; `SproutFace.cpp`), with no captions or text. They blink, follow the
person (thermal), open wider while listening and bob while talking.

**Face names** `happy thirsty shocked love sleepy annoyed cold hot lonely`. Defined in `SproutFace.cpp` (`parseFace`),
`SproutMood.cpp` (`moodName`) and `server/app/sprout.py` (`FACES`).

**Event kinds** (`events.kind`). The firmware emits: `visit`, `cold`, `hot`, `quiet`, `boot` (and `watered`, `overwatered`, `thirsty`
with a soil probe). The server writes `chat` and `family_message` `{message}`. The web pages render them.

**Device → Supabase:** `POST {SUPABASE_URL}/rest/v1/rpc/sprout_ingest` with the anon key:
`{p_device_key, p_reading: {moisture,temp_c,humidity,distance_cm,presence,light} | null, p_events: [{kind, detail}]}`.

**Device ↔ server (WebSocket at `/` or `/ws/esp32`).** The device sends `Authorization: Bearer <device_key>`, which is looked up in `devices`.

- Device → server, text frames: `{"type":"sensor",...}` (1 Hz while chatting), `{"type":"event","kind","detail"}`,
  `{"type":"instruction","msg":"INTERRUPT"|"END_SESSION"}`.
- Server → device: `{"type":"auth",...}`, then `{"type":"server","msg":X}`. X is one of:
  - `RESPONSE.CREATED` / `RESPONSE.COMPLETE` / `RESPONSE.ERROR`
  - `TRANSCRIPT.USER` / `TRANSCRIPT.AGENT` `{text}`
  - `FACE` `{face, hold_ms}`
  - `ACTION` `{name}`
  - `SESSION.END`
- Audio: 16 kHz PCM16 up, Opus 24 kHz down.

**Family notes** (`notes` table, written by the web page and the Telegram bot): at chat start, every 15 s during a chat, and
when asked (`check_family_notes`), the server reads undelivered notes aloud with the sender's name (a name column on the note if
there is one, else the linked `family_members` row). `delivered_at` is set only after the reply that carried them has been
spoken in full; an interrupted or dropped reply leaves them unread (`server/app/chat.py`, `sprout.py`, `db.py`).

**Live heat-map** (the app's "Warmth by the windowsill"): the board sends its 8x8 thermal grid (tenths of a °C) about once a
second: `POST /thermal` on the server while idle, inside the voice socket's `sensor` frame (`grid`) during a chat. The server
keeps only the latest frame in memory (`server/app/thermal.py`). The web reads it through its family-only route
`web/app/api/thermal/route.ts` → `GET /thermal/latest` (both authorised with the device key) and `ThermalView.tsx` draws it.

**Database:** `supabase/migrations/`. Add a new migration file. Never edit one that has been applied: the cloud project already has them.

## Deploying the server

```bash
cd server
railway up --service sprout-server --detach -m "what changed"   # project "sprout" (railway link --project sprout)
railway deployment list --service sprout-server --json          # wait for SUCCESS
curl https://sprout-server-production-e797753c.up.railway.app/health
```

Railway variables: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL`, `GEMINI_API_VERSION`,
and that's it (`OPENAI_API_KEY`/`HF_TOKEN` are left over and unused). Change them with `railway variable set K=V --service sprout-server`.

## Gotchas

- **WiFi is 2.4 GHz only.** The board can't see 5/6 GHz networks; at Encode, "Encode Club" isn't on 2.4 GHz.
  The board logs every network it can see at boot (`[Sprout] N WiFi networks in range`). Set `SPROUT_WIFI_SSID` / `PASS` in
  `secrets.h`, or join the board's **SPROUT** hotspot from a phone and pick one there.
- **google-genai 3.x** defaults to an API version without Live, which returns a 404. `chat.py` pins `GEMINI_API_VERSION=v1beta`.
- **Firmware tasks:** `sproutNetworkTick()` runs inside ElatoAI's `networkTask` with `wsMutex` held. Only call `webSocket.*` there.
  Other tasks set flags (`sproutStartVoice` / `sproutEndVoice`). Never block in it: HTTP calls belong in `SproutTelemetry`'s task.
- **Firmware I2C:** the OLED shares SDA 11 / SCL 10 with the audio codecs and the amp's TCA9555. The thermal camera has its own bus (Wire1).
- **Running the server locally:** use `./dev.sh`, or point the board at it with `VOICE_HOST` = your LAN IP, `VOICE_PORT 8020`, `VOICE_TLS 0`.
  Port 8000 is often taken by Docker. Local Supabase uses ports 54421+ so it can run next to ElatoAI's (54321).
- **Next.js 16:** read `web/AGENTS.md` and `web/node_modules/next/dist/docs/` before touching routing or caching.

## Open TODOs (good first tasks)

- Soil probe back on (ADC1 pin, e.g. IO4 if the DHT moves) to bring back the "watered" moment.
- Mood LED on the RGB LED when idle (ElatoAI's `LEDHandler` owns it today).
- A family → Gran message path: Sprout reads a note from the family aloud at the next chat.
- Pin TLS certificates (Supabase and Railway) instead of `setInsecure()`.
- A passcode or auth on the family page.
