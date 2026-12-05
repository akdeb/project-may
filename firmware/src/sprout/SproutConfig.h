#pragma once
// Sprout's hardware and behaviour knobs. Everything a teammate is likely to tweak lives here.
// Secrets (keys, server addresses) are in secrets.h (copy secrets.example.h).
#include <Arduino.h>

// ---------------- pins (elato-voice-v1 board) ----------------
// Taken by the board: I2S 12-16, I2C 10/11 (codecs + OLED), RGB LED 38/39/47, button 6.
// Set a pin to -1 to say "not fitted": that sensor is skipped and reads as missing.
constexpr int PIN_SOIL   = 4;   // capacitive/resistive soil probe, analog out (ADC1)
constexpr int PIN_DHT    = 5;   // DHT22 (or DHT11) data, 10k pull-up to 3V3
constexpr int PIN_PIR    = 7;   // HC-SR501 PIR out (3V3 logic)
constexpr int PIN_US_TRIG = 8;  // HC-SR04 trigger
constexpr int PIN_US_ECHO = 9;  // HC-SR04 echo: 5 V! use a divider (1k/2k) or an HC-SR04P (3V3 version)
constexpr int PIN_LDR    = 1;   // optional light sensor (LDR + 10k divider), ADC1. -1 if not fitted
constexpr int PIN_SERVO  = -1;  // leaf servo, not written yet ("only if ahead"): GPIO3 is free for it

#define SPROUT_DHT_TYPE DHT22   // DHT11 if that's what's in the kit

// ---------------- calibration ----------------
// Soil: raw 12-bit ADC at the two ends. Read them from the "[Sprout] soil raw=" log:
// probe in air (dry), then in a cup of water (wet). Either direction works.
constexpr int SOIL_DRY_RAW = 3000;
constexpr int SOIL_WET_RAW = 1300;
// Light: raw ADC in a dark room vs. under a lamp.
constexpr int LDR_DARK_RAW = 200;
constexpr int LDR_BRIGHT_RAW = 3500;

// ---------------- behaviour ----------------
constexpr float DRY_PCT = 30;          // below: thirsty
constexpr float WET_PCT = 75;          // above: soaked
constexpr float WATERED_RISE_PCT = 8;  // a rise this big within WATERED_WINDOW_MS = "she watered me"
constexpr uint32_t WATERED_WINDOW_MS = 15000;
constexpr float COLD_C = 16;           // the room is chilly (for her too)
constexpr float HOT_C = 28;
constexpr uint32_t TEMP_HOLD_MS = 2 * 60 * 1000;  // must stay cold/hot this long before it counts
constexpr float NEAR_CM = 120;         // ultrasonic: someone is standing at the windowsill
constexpr uint32_t AWAY_BEFORE_VISIT_MS = 60 * 1000;      // absent this long, then present = a new visit
constexpr uint32_t QUIET_AFTER_MS = 4ul * 60 * 60 * 1000; // no presence for 4 h (while light) = "quiet" event

// Voice: walking up starts a chat (the greeting), at most once per AUTO_GREET_COOLDOWN_MS.
constexpr bool AUTO_GREET = true;
constexpr uint32_t AUTO_GREET_COOLDOWN_MS = 10ul * 60 * 1000;
constexpr uint32_t VOICE_IDLE_END_MS = 45 * 1000;   // nobody said anything for this long: hang up
constexpr uint32_t VOICE_MAX_MS = 10ul * 60 * 1000; // hard cap on one chat
constexpr uint32_t VOICE_CONNECT_TIMEOUT_MS = 15 * 1000;

// Telemetry to Supabase
constexpr uint32_t READING_INTERVAL_MS = 60 * 1000;  // one row in `readings` a minute
constexpr uint32_t LIVE_FRAME_MS = 1000;             // sensor frame to the voice server during a chat
