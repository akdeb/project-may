# Sprout 🌱

**A plant that looks after Gran while she looks after it.**

Sprout is a talking plant on an older person's windowsill. She waters it and chats to it, and it keeps her company.
Without a camera or anything she has to wear, it also lets the family know she's up and about:

> *Sprout says: Mum watered me at 9, we chatted twice, and the room's a cosy 20°C.*

Watering, walking past and talking to the plant all count as check-ins. Every sensor does two jobs:

| Sensor | For the plant | For Gran / family |
|---|---|---|
| Soil moisture | "I'm thirsty" | A jump in moisture means she watered it today |
| Temp + humidity (DHT22) | "It's too cold for me" | Cold-room alert, for her too |
| PIR | "Hey! How's your day?" | Activity: she's been in the room |
| Ultrasonic | Notices her walking up and greets her | Counts visits through the day |
| Light (optional) | Sleepy at night | Doesn't count the night as a quiet spell |
| Voice + OLED face | The plant's personality | Daily chat, "want me to tell your grandson hi?" |

Sprout reports what it noticed ("hasn't seen her since this morning"). **It never claims to detect falls, illness or emergencies.**

## How it fits together

```
 ┌───────────── firmware/ (ESP32-S3) ─────────────┐
 │ sensors → mood + events → OLED face            │
 │   │                         ▲ captions, faces  │
 │   │ readings + events       │                  │
 │   │ (always, HTTPS)         │ voice chat (WS, only when someone's there)
 └───┼─────────────────────────┼──────────────────┘
     ▼                         ▼
 supabase/  ◄──── service ──── voice-server/  (Deno, ElatoAI relay)
 Postgres         role         Deepgram / pipeline STT→LLM→TTS + Sprout tools
 devices, readings,
 events, conversations,
 summaries
     ▲
     │ service role (server side)
 web/  (Next.js on Vercel): the family page + one Claude call for the daily summary
```

| Directory | What | Stack | Start reading |
|---|---|---|---|
| [`firmware/`](firmware/README.md) | The plant: sensors, face, voice | PlatformIO, Arduino, ESP32-S3 | `src/sprout/SproutConfig.h` |
| [`voice-server/`](voice-server/README.md) | Speech ↔ AI relay, Sprout's personality and tools | Deno | `models/pipeline/tools/sprout.ts` |
| [`supabase/`](supabase/README.md) | Database, the device ingest RPC | Postgres, Supabase CLI | `migrations/` |
| [`web/`](web/README.md) | Family page | Next.js 16, Tailwind, Vercel | `components/FamilyPage.tsx` |
| [`docs/`](docs/) | [Wiring](docs/wiring.md), [demo script](docs/demo.md) | | |

## Run it locally

You need Docker (for Supabase), Deno, Node 20+, PlatformIO and a Deepgram API key.

```bash
# 1. Database
supabase start                        # prints API URL, anon key, service_role key
                                      # (migrations + seed run automatically; seed key: dev-sprout-key)

# 2. Voice server
cd voice-server && cp .env.example .env   # SUPABASE_SERVICE_ROLE_KEY, DEEPGRAM_API_KEY
deno task dev                              # ws://0.0.0.0:8000

# 3. Family page
cd web && cp .env.example .env.local       # SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY (optional)
npm install && npm run dev                 # http://localhost:3000, shows the seeded day straight away

# 4. Plant
cd firmware && cp src/sprout/secrets.example.h src/sprout/secrets.h
#   SUPABASE_URL / VOICE_HOST = your laptop's LAN IP (not 127.0.0.1), SUPABASE_ANON_KEY from step 1
pio run -e sprout -t upload && pio device monitor
#   first boot: join the "SPROUT" WiFi hotspot from your phone and pick the venue WiFi
```

The board and the laptop must be on the same network. Hackathon WiFi often blocks device-to-device traffic. If yours does,
use a phone hotspot, or deploy voice-server and use Supabase cloud.

**No hardware yet?** The web page works off the seed data. To fake the plant, call the ingest RPC:

```bash
curl -X POST "$SUPABASE_URL/rest/v1/rpc/sprout_ingest" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" \
  -H "Content-Type: application/json" \
  -d '{"p_device_key":"dev-sprout-key","p_reading":{"moisture":60,"temp_c":15},"p_events":[{"kind":"watered","detail":{"from":20,"to":60}}]}'
```

## Build plan (about 5 hours)

1. **By 12:45:** soil, temp/humidity and presence all reading on the board (`[Sprout] soil raw=...` in the serial log).
2. **By 14:00:** mood states and the face on the OLED (already in `SproutMood` / `SproutFace`: tune thresholds).
3. **By 15:30:** voice. Sprout speaks its states and holds a short chat (voice-server + Deepgram key).
4. **By 16:15:** the family page shows today's summary.
5. **By 16:45:** rehearse ([demo.md](docs/demo.md)) and record a backup video.
6. **Only if ahead:** leaf servo, LEDs for mood.

## Credits

The voice stack (firmware audio, Deno relay) comes from [ElatoAI](https://github.com/akdeb/ElatoAI).
