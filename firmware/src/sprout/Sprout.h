#pragma once
// Sprout: the glue between the sensors, the face, Supabase and the ElatoAI voice stack.
//
// Unlike a stock Elato device (button -> talk -> deep sleep), Sprout is always on (USB powered)
// and only opens the voice socket when there's someone to talk to:
//   - someone walks up (PIR / ultrasonic) -> Sprout greets them (AUTO_GREET, with a cooldown)
//   - the button is tapped                -> chat
//   - 45 s of silence, a long press, or the server's SESSION.END -> hang up, back to idle
// Sensors and events go to Supabase all the time (SproutTelemetry), chat or not.
#include <Arduino.h>
#include <ArduinoJson.h>

void sproutSetup();          // from setup(): sensors, face, telemetry, sensor task
void sproutNetworkTick();    // from networkTask (wsMutex held): runs the voice socket when a chat is on
bool sproutVoiceActive();
void sproutStartVoice(const char *why);
void sproutEndVoice(const char *why);
void sproutOnWsConnected();
void sproutOnWsDisconnected();
// "server" messages from the voice server. Returns true if Sprout handled it.
bool sproutHandleServerMessage(const String &msg, JsonDocument &doc);
