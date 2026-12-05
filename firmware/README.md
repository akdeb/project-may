# firmware/

ESP32-S3 firmware for Sprout. The voice stack (mic, speaker, Opus, WebSocket, WiFi setup portal) is
ElatoAI's `firmware-arduino`, unchanged where possible. Everything Sprout-specific is in `src/sprout/`
and switched on by `-D SPROUT` (the `sprout` env).

```bash
cp src/sprout/secrets.example.h src/sprout/secrets.h   # then fill it in
pio run -e sprout -t upload && pio device monitor
```

WiFi comes from `secrets.h`, and it must be a **2.4 GHz** network: the board logs every network it can see at boot. If none of
the known networks is in range, the board makes a hotspot called **SPROUT**. Join it from your phone and pick a network there.
Wiring: [docs/wiring.md](../docs/wiring.md).
If upload fails with "No serial data received", hold BOOT, tap RESET, release BOOT, retry.

## What's where

| File | Does |
|---|---|
| `src/sprout/SproutConfig.h` | **Pins, calibration, thresholds, timings.** Start here. |
| `src/sprout/secrets.h` | WiFi, Supabase URL + anon key, device key, server address (gitignored) |
| `src/sprout/SproutSensors.*` | DHT22, HC-SR04, thermal (+ optional soil, PIR, LDR) → `SproutReading` |
| `src/sprout/SproutThermal.*` | AMG8833 8x8 thermal camera: presence and where the person is (the eyes follow them) |
| `src/sprout/SproutServo.*` | Leaf servo moves: wave, dance, perk, droop, nod, shiver, rest |
| `src/sprout/SproutMood.*` | Readings → mood (face) and events: watered, overwatered, thirsty, visit, cold, hot, quiet |
| `src/sprout/SproutTelemetry.*` | Uploads readings (1/min) and events to Supabase `rpc/sprout_ingest`, own task |
| `src/sprout/SproutFace.*` | OLED: plant + face on the left, captions (chat) or stats (idle) on the right |
| `src/sprout/Sprout.*` | Glue: sensor task, starts/ends voice chats, streams live frames to the voice server |
| everything else in `src/` | ElatoAI. Hooks into Sprout are all behind `#ifdef SPROUT` (main.cpp, Audio.cpp, Config.cpp) |

## Behaviour

- Always on, never deep-sleeps.
- Someone walks up (the thermal camera sees a warm body, or the ultrasonic reads < 120 cm). Sprout waves and opens a voice chat
  to greet them. This happens at most once every 10 min.
- The server can move the leaves mid-chat: `ACTION` messages, picked by NeuDecide/OpenAI.
- The button: tap to start a chat or interrupt Sprout; hold or double-tap to hang up.
- A chat ends after 45 s of silence, when the server sends `SESSION.END`, or after 10 min.
- Readings and events go to Supabase all the time, whether or not a chat is open.

## Calibrating the soil probe

Watch the serial log for `[Sprout] soil raw=...`. Note the value in air (dry) and in a cup of water (wet),
then put both in `SOIL_DRY_RAW` / `SOIL_WET_RAW`. Either direction works.
