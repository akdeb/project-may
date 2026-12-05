# firmware/

ESP32-S3 firmware for Sprout. The voice stack (mic, speaker, Opus, WebSocket, WiFi setup portal) is
ElatoAI's `firmware-arduino`, unchanged where possible. Everything Sprout-specific is in `src/sprout/`
and switched on by `-D SPROUT` (the `sprout` env).

```bash
cp src/sprout/secrets.example.h src/sprout/secrets.h   # then fill it in
pio run -e sprout -t upload && pio device monitor
```

First boot: the board makes a WiFi hotspot called **SPROUT**. Join it from your phone and pick the real network.
If upload fails with "No serial data received", hold BOOT, tap RESET, release BOOT, retry.

## What's where

| File | Does |
|---|---|
| `src/sprout/SproutConfig.h` | **Pins, calibration, thresholds, timings.** Start here. |
| `src/sprout/secrets.h` | Supabase URL + anon key, device key, voice server address (gitignored) |
| `src/sprout/SproutSensors.*` | Soil (ADC), DHT22, PIR, HC-SR04, optional LDR → `SproutReading` |
| `src/sprout/SproutMood.*` | Readings → mood (face) and events: watered, overwatered, thirsty, visit, cold, hot, quiet |
| `src/sprout/SproutTelemetry.*` | Uploads readings (1/min) and events to Supabase `rpc/sprout_ingest`, own task |
| `src/sprout/SproutFace.*` | OLED: plant + face on the left, captions (chat) or stats (idle) on the right |
| `src/sprout/Sprout.*` | Glue: sensor task, starts/ends voice chats, streams live frames to the voice server |
| everything else in `src/` | ElatoAI. Hooks into Sprout are all behind `#ifdef SPROUT` (main.cpp, Audio.cpp, Config.cpp) |

## Behaviour

- Always on, never deep-sleeps.
- Someone walks up (PIR, or ultrasonic < 120 cm), and Sprout opens a voice chat and greets them. This happens at most once every 10 min.
- The button: tap to start a chat or interrupt Sprout; hold or double-tap to hang up.
- A chat ends after 45 s of silence, when the server sends `SESSION.END`, or after 10 min.
- Readings and events go to Supabase all the time, whether or not a chat is open.

## Calibrating the soil probe

Watch the serial log for `[Sprout] soil raw=...`. Note the value in air (dry) and in a cup of water (wet),
then put both in `SOIL_DRY_RAW` / `SOIL_WET_RAW`. Either direction works.
