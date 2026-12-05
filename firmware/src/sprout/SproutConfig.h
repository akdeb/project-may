#pragma once
// Sprout's hardware and behaviour knobs. Everything a teammate is likely to tweak lives here.
// Secrets (keys, server addresses) are in secrets.h (copy secrets.example.h).
#include <Arduino.h>

// ---------------- pins (elato-voice-v1 board) ----------------
// Taken by the board: I2S 12-16, I2C 10/11 (codecs + OLED), RGB LED 38/39/47, button 6.
// Headers: H1-H6 = GPIO3/4/5/7/8/9 (signal, 3V3, GND). H8 = GPIO40/41/42 + expander pins.
// Set a pin to -1 to say "not fitted": that sensor is skipped and reads as missing.
//
// Current build:  servo IO3 | DHT22 IO4 | soil A0 IO5, D0 IO7 | AMG8833 thermal IO8/IO9 | OLED on I2C
constexpr int PIN_SERVO   = 3;   // leaf servo 1 (header 3V3, as on the robot)
constexpr int PIN_SERVO2  = -1;  // second servo: not fitted (one servo, on IO3)
constexpr int SERVO2_DIR  = 1;   // -1 to mirror servo 2 (e.g. arms facing each other)
constexpr int PIN_DHT     = 4;   // DHT22 data
constexpr int PIN_US_TRIG = -1;  // HC-SR04: not fitted (IO5/IO7 went to the soil sensor)
constexpr int PIN_US_ECHO = -1;
constexpr int PIN_THERMAL_A = 8; // AMG8833 on its own I2C bus (Wire1), as in the robot build.
constexpr int PIN_THERMAL_B = 9; //   SDA/SCL order doesn't matter: both are tried.
constexpr int PIN_SOIL    = 5;   // soil module A0 (analog, ADC1): the moisture %
constexpr int PIN_SOIL_D0 = 7;   // soil module D0: LOW = wet past the threshold set on its knob. -1 if not wired
constexpr int PIN_PIR     = -1;  // PIR: not fitted (the thermal camera does presence)
constexpr int PIN_LDR     = -1;  // light sensor: not fitted

constexpr int DHT_MODEL = 22;   // 22 for DHT22/AM2302, 11 for DHT11

// ---------------- calibration ----------------
// Soil: raw 12-bit ADC at the two ends. Defaults from ElatoAI's AssemblyAI plant demo, same probe type:
// it reads HIGHER when watered (~1000-1080 in dry soil, a pour pushes it to ~1430+). Either direction works.
// Calibrate from the "[Sprout] ... soil raw=" log: probe in dry soil, then in a cup of water.
// THIS pot, measured: ~784 before watering, ~855 after a big pour (higher = wetter, but a small swing).
constexpr int SOIL_DRY_RAW = 780;
constexpr int SOIL_WET_RAW = 900;
// Light: raw ADC in a dark room vs. under a lamp.
constexpr int LDR_DARK_RAW = 200;
constexpr int LDR_BRIGHT_RAW = 3500;

// ---------------- behaviour ----------------
constexpr float DRY_PCT = 30;          // below: thirsty
constexpr float WET_PCT = 75;          // above: soaked
constexpr float WATERED_RISE_PCT = 20;  // a rise this big within WATERED_WINDOW_MS = "she watered me"
constexpr uint32_t WATERED_WINDOW_MS = 15000;
constexpr float COLD_C = 16;           // the room is chilly (for her too)
constexpr float HOT_C = 28;
constexpr uint32_t TEMP_HOLD_MS = 2 * 60 * 1000;  // must stay cold/hot this long before it counts
constexpr float NEAR_CM = 120;         // ultrasonic: someone is standing at the windowsill
constexpr float THERMAL_WARM_C = 1.5;  // a pixel this much warmer than the room counts as a person
constexpr float THERMAL_LOOK_SIGN = 1; // eyes look away from people instead of at them? flip to -1
constexpr bool THERMAL_LOOK_ROWS = true; // eyes follow up/down instead of left/right? set false

// Leaf servo (degrees the servo sees). REST is where the leaves sit normally.
constexpr float SERVO_REST_DEG = 90, SERVO_MIN_DEG = 25, SERVO_MAX_DEG = 155;
// Always moving: with nothing else to do, the servo swings SERVO_MIN <-> SERVO_MAX every SERVO_SWEEP_MS, forever
// (exactly the bench test). No voice, button or network involved. false = only move on actions.
constexpr bool SERVO_ALWAYS_SWEEP = true;
constexpr uint32_t SERVO_SWEEP_MS = 1000;
constexpr float SERVO_GAIN = 1.7; // scales every move: a +-35 deg wave becomes +-60, like the bench test
constexpr uint32_t AWAY_BEFORE_VISIT_MS = 60 * 1000;      // absent this long, then present = a new visit
constexpr uint32_t QUIET_AFTER_MS = 4ul * 60 * 60 * 1000; // no presence for 4 h (while light) = "quiet" event

// Voice: walking up starts a chat (the greeting), at most once per AUTO_GREET_COOLDOWN_MS.
constexpr bool AUTO_GREET = true;
constexpr uint32_t AUTO_GREET_COOLDOWN_MS = 10ul * 60 * 1000;
constexpr uint32_t VOICE_IDLE_END_MS = 45 * 1000;   // nobody said anything for this long: hang up
constexpr uint32_t VOICE_MAX_MS = 10ul * 60 * 1000; // hard cap on one chat
constexpr uint32_t VOICE_CONNECT_TIMEOUT_MS = 15 * 1000;

// Telemetry to Supabase
constexpr uint32_t READING_INTERVAL_MS = 5 * 1000;   // one row in `readings` every 5 s
constexpr uint32_t THERMAL_FEED_MS = 1000;           // live heat-map frame to the server for the app (0 = off)
constexpr uint32_t LIVE_FRAME_MS = 1000;             // sensor frame to the voice server during a chat
