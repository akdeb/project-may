# Sprout 🌱

**A plant that looks after Gran while she looks after it.**

Sprout is a talking plant on an older person's windowsill. She waters it and chats to it, and it keeps her company.
Without a camera or anything she has to wear, it also lets the family know she's up and about:

> *Sprout says: Mum watered me at 9, we chatted twice, and the room's a cosy 20°C.*

Walking past it and talking to it count as check-ins. Every sensor does two jobs:

| Part | For the plant | For Gran / family |
|---|---|---|
| Thermal camera (8x8, heat only) | Eyes follow her around the room | She's been in the room: visits through the day |
| Ultrasonic | Notices her walking up and greets her | Counts visits |
| DHT22 temp + humidity | "It's chilly in here" | Cold-room alert, for her too |
| Leaf servo | Waves hello, dances, shivers when it's cold | |
| Voice + OLED face | The plant's personality and face | Daily chat, "want me to tell your grandson hi?" |

Sprout reports what it noticed ("hasn't seen her since this morning"). **It never claims to detect falls, illness or emergencies.**

## How it fits together

```
 ┌──────────── firmware/ (ESP32-S3) ────────────┐
 │ thermal, ultrasonic, DHT22 → mood + events    │
 │ OLED face · leaf servo · mic + speaker        │
 └──┬──────────────────────────────┬────────────┘
    │ readings + events            │ voice chat (wss, when someone's there)
    │ (HTTPS, always)              ▼
    │                 server/  FastAPI on Railway
    │                   Gemini Live (voice) · NeuDecide + OpenAI (leaf moves)
    ▼                   │
 Supabase  ◄────────────┘  devices, readings, events, conversations, summaries
    ▲
    │
 web/  Next.js on Vercel: the family pages + an OpenAI daily summary
```

| Directory | What | Stack | Start reading |
|---|---|---|---|
| [`firmware/`](firmware/README.md) | The plant: sensors, face, leaves, voice | PlatformIO, Arduino, ESP32-S3 | `src/sprout/SproutConfig.h` |
| [`server/`](server/README.md) | Voice chats, Sprout's personality, leaf moves | FastAPI, Gemini Live, OpenAI, NeuDecide | `app/sprout.py` |
| [`supabase/`](supabase/README.md) | Database, the device ingest RPC | Postgres | `migrations/` |
| [`web/`](web/README.md) | Family pages | Next.js 16, Vercel | `components/` |
| [`docs/`](docs/) | [Wiring](docs/wiring.md), [demo script](docs/demo.md) | | |

Deployed: the server is at `wss://sprout-server-production-e797753c.up.railway.app` (Railway project `sprout`), and the
database is on Supabase cloud. Details are in [AGENTS.md](AGENTS.md).

## Run it

```bash
# Plant: flash it (secrets.h already points at Railway + Supabase cloud; WiFi must be 2.4 GHz)
cd firmware && cp src/sprout/secrets.example.h src/sprout/secrets.h   # fill in the Supabase anon key
pio run -e sprout -t upload && pio device monitor

# Server + family page on your laptop instead (optional)
cp server/.env.example server/.env && cp web/.env.example web/.env.local   # fill in keys
./dev.sh
```

Without hardware, the family page works off seed data. To fake the plant, call the ingest RPC:

```bash
curl -X POST "$SUPABASE_URL/rest/v1/rpc/sprout_ingest" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" \
  -H "Content-Type: application/json" \
  -d '{"p_device_key":"dev-sprout-key","p_reading":{"temp_c":15},"p_events":[{"kind":"visit","detail":{}}]}'
```

## Credits

The firmware's voice stack comes from [ElatoAI](https://github.com/akdeb/ElatoAI), and the server borrows from elato-pyserver.
NeuDecide is by [Neuphonic](https://huggingface.co/neuphonic/neudecide).
