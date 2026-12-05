#pragma once
// Turns readings into (a) Sprout's mood, shown on the face, and (b) events:
//   watered, overwatered, thirsty, visit, cold, hot, quiet
// Events go to Supabase (family page) and, during a chat, to the voice server.
#include "SproutSensors.h"

enum class Mood : uint8_t { HAPPY, THIRSTY, SOAKED, COLD, HOT, LONELY, SLEEPY };
const char *moodName(Mood m); // matches the face names in voice-server/models/pipeline/tools/sprout.ts

struct SproutEvent {
  char kind[16];
  char detail[96]; // a JSON object, e.g. {"from":22,"to":58}
};

namespace mood {
// Feed every reading. Calls emit() for each new event. Returns true if this reading starts a visit.
bool update(const SproutReading &r, void (*emit)(const SproutEvent &));
Mood current();
uint32_t lastPresenceMs();
} // namespace mood
