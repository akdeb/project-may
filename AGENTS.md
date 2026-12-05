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

Inside the server:

- **Voice:** Gemini Live (`gemini-3.8-live`, API version `v1beta`).
- **Intelligence:** OpenAI (`gpt-5.4-mini`). It picks leaf moves from the transcript and writes the daily family summary in `web/`.
- **NeuDecide:** runs in-process. It turns audio into a leaf move in about 40 ms on the CPU; the gated weights are fetched with `HF_TOKEN`.

There's no Deno or local model anywhere.

## Directory ownership

| Dir | Owns | Verify before you say it works |
|---|---|---|
| `firmware/` | Sensors, mood/events, OLED face, leaf servo, voice chat lifecycle | `cd firmware && pio run -e sprout` builds. Hardware behaviour needs the serial log |
| `server/` | Device auth, Gemini Live chats, Sprout persona + tools, leaf moves (NeuDecide + OpenAI) | `cd server && uv run python -c "import main"`, then `/health` |
| `supabase/` | Schema, RLS, `sprout_ingest` RPC, seed | `supabase db reset` applies cleanly (local) |
| `web/` | Family pages, daily summary | `cd web && npx tsc --noEmit && npm run lint && npm run build` |
| `docs/` | Wiring, demo script | |

`firmware/` is a fork of ElatoAI's `firmware-arduino`. Put Sprout code in `firmware/src/sprout/` and touch the ElatoAI
files only through small `#ifdef SPROUT` hooks (`main.cpp`, `Audio.cpp`, `Config.cpp`). `server/` borrows from
`elato-pyserver`: the Opus packetizer and the Gemini 3.8 receive loop.

## Hardware (current build)

| Part | Pin | Notes |
|---|---|---|
| Leaf servo | IO3 | 5 V from a separate supply, grounds joined. Raw LEDC (timer 0, channel 0), not an Arduino servo lib. The RGB LED's `analogWrite()` takes channels 7/6/5 (timers 3/2): don't use those |
| DHT22 (temp + humidity) | IO4 | |
| HC-SR04 ultrasonic | TRIG IO5, ECHO IO7 | ECHO is 5 V: divider, or the HC-SR04P |
| AMG8833 thermal camera | IO8 / IO9 (Wire1) | Same as the robot build. Gives presence and makes the eyes follow the person |
| OLED SSD1306 | I2C SDA 11 / SCL 10 | Shared with the audio codecs |
| Soil, PIR, LDR | not fitted | Set to `-1` in `SproutConfig.h`. Without a soil probe there's no "watered" event |

The board has 8 MB OPI PSRAM, and it's enabled in the `sprout` env. It's needed for two TLS links plus Opus.

## Contracts (change both sides together)

**Leaf moves:** `wave dance perk droop nod shiver rest`. Defined in `firmware/src/sprout/SproutServo.cpp` (`ANIMS`) and
`server/app/sprout.py` (`ACTIONS`, which also lists the transcript words NeuDecide's pick must match).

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

**How a leaf move is chosen** (`server/app/actions.py`): when Gemini starts answering, the last utterance goes to NeuDecide.
NeuDecide's pick only counts if the transcript contains one of that move's `asks` words; it fires on plain chat otherwise.
If it doesn't count, OpenAI picks from the transcript (about 3 s), or nothing. With both off, Gemini gets a `move_leaves` tool instead.
Separately, the firmware moves on its own events: visit → wave, cold → shiver.

**Database:** `supabase/migrations/`. Add a new migration file. Never edit one that has been applied: the cloud project already has them.

## Deploying the server

```bash
cd server
railway up --service sprout-server --detach -m "what changed"   # project "sprout" (railway link --project sprout)
railway deployment list --service sprout-server --json          # wait for SUCCESS
curl https://sprout-server-production-e797753c.up.railway.app/health
```

Railway variables: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL`, `GEMINI_API_VERSION`,
`OPENAI_API_KEY`, `OPENAI_ACTION_MODEL` and `HF_TOKEN`. Change them with `railway variable set K=V --service sprout-server`.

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
