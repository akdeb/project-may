#ifdef SPROUT
#include "SproutMood.h"
#include "SproutConfig.h"

namespace {
Mood cur = Mood::HAPPY;

// moisture history for the "watered" detector: one sample a second, ~20 s
constexpr int HIST = 20;
float hist[HIST];
int histN = 0, histI = 0;
uint32_t lastHistAt = 0;

uint32_t lastWateredAt = 0;
bool thirstyArmed = true, soakedArmed = true;
uint32_t drySince = 0;

uint32_t coldSince = 0, hotSince = 0;
bool coldArmed = true, hotArmed = true;

bool present = false;
uint32_t lastPresence = 0, absentSince = 0;
bool quietArmed = true;

void emitEvent(void (*emit)(const SproutEvent &), const char *kind, const char *detail = "{}") {
  SproutEvent e;
  strlcpy(e.kind, kind, sizeof e.kind);
  strlcpy(e.detail, detail, sizeof e.detail);
  Serial.printf("[Sprout] event %s %s\n", e.kind, e.detail);
  emit(e);
}

// Lowest moisture in the last `ms` (from the 1 Hz history).
float minOver(uint32_t ms) {
  float m = NAN;
  int n = min<int>(histN, int(ms / 1000));
  for (int k = 1; k <= n; k++) {
    float v = hist[(histI - k + HIST) % HIST];
    if (isnan(m) || v < m) m = v;
  }
  return m;
}
} // namespace

const char *moodName(Mood m) {
  switch (m) {
  case Mood::THIRSTY: return "thirsty";
  case Mood::SOAKED: return "shocked";
  case Mood::COLD: return "cold";
  case Mood::HOT: return "hot";
  case Mood::LONELY: return "lonely";
  case Mood::SLEEPY: return "sleepy";
  default: return "happy";
  }
}

namespace mood {

bool update(const SproutReading &r, void (*emit)(const SproutEvent &)) {
  const uint32_t now = r.at_ms;
  char buf[96];
  bool visitStarted = false;

  // ---- soil ----
  if (!isnan(r.moisture)) {
    if (now - lastHistAt >= 1000) {
      lastHistAt = now;
      hist[histI] = r.moisture;
      histI = (histI + 1) % HIST;
      histN = min(histN + 1, HIST);
    }
    float low = minOver(WATERED_WINDOW_MS);
    if (!isnan(low) && r.moisture - low >= WATERED_RISE_PCT && now - lastWateredAt > 2 * 60 * 1000) {
      lastWateredAt = now;
      snprintf(buf, sizeof buf, "{\"from\":%d,\"to\":%d}", int(low), int(r.moisture));
      emitEvent(emit, "watered", buf);
      thirstyArmed = true;
    }
    if (r.moisture > WET_PCT && soakedArmed) {
      soakedArmed = false;
      emitEvent(emit, "overwatered");
    } else if (r.moisture < WET_PCT - 10) {
      soakedArmed = true;
    }
    if (r.moisture < DRY_PCT) {
      if (!drySince) drySince = now;
      if (thirstyArmed && now - drySince > 60 * 1000) {
        thirstyArmed = false;
        snprintf(buf, sizeof buf, "{\"moisture\":%d}", int(r.moisture));
        emitEvent(emit, "thirsty", buf);
      }
    } else {
      drySince = 0;
    }
  }

  // ---- room temperature (it's for her as much as the plant) ----
  if (!isnan(r.temp_c)) {
    if (r.temp_c < COLD_C) {
      if (!coldSince) coldSince = now;
      if (coldArmed && now - coldSince > TEMP_HOLD_MS) {
        coldArmed = false;
        snprintf(buf, sizeof buf, "{\"temp_c\":%.1f}", r.temp_c);
        emitEvent(emit, "cold", buf);
      }
    } else {
      coldSince = 0;
      if (r.temp_c > COLD_C + 1) coldArmed = true;
    }
    if (r.temp_c > HOT_C) {
      if (!hotSince) hotSince = now;
      if (hotArmed && now - hotSince > TEMP_HOLD_MS) {
        hotArmed = false;
        snprintf(buf, sizeof buf, "{\"temp_c\":%.1f}", r.temp_c);
        emitEvent(emit, "hot", buf);
      }
    } else {
      hotSince = 0;
      if (r.temp_c < HOT_C - 1) hotArmed = true;
    }
  }

  // ---- presence: visits and quiet spells ----
  if (r.presence) {
    if (!present && (lastPresence == 0 || now - absentSince > AWAY_BEFORE_VISIT_MS)) {
      snprintf(buf, sizeof buf, "{\"distance_cm\":%d,\"pir\":%s}", isnan(r.distance_cm) ? -1 : int(r.distance_cm),
               r.pir ? "true" : "false");
      emitEvent(emit, "visit", buf);
      visitStarted = true;
    }
    present = true;
    lastPresence = now;
    quietArmed = true;
  } else {
    if (present) absentSince = now;
    present = false;
    bool daylight = isnan(r.light) || r.light > 20; // don't call the night "quiet"
    if (quietArmed && lastPresence && daylight && now - lastPresence > QUIET_AFTER_MS) {
      quietArmed = false;
      snprintf(buf, sizeof buf, "{\"hours\":%u}", unsigned((now - lastPresence) / 3600000));
      emitEvent(emit, "quiet", buf);
    }
  }

  // ---- mood (most urgent first) ----
  if (!isnan(r.moisture) && r.moisture > WET_PCT) cur = Mood::SOAKED;
  else if (!isnan(r.moisture) && r.moisture < DRY_PCT) cur = Mood::THIRSTY;
  else if (!isnan(r.temp_c) && r.temp_c < COLD_C) cur = Mood::COLD;
  else if (!isnan(r.temp_c) && r.temp_c > HOT_C) cur = Mood::HOT;
  else if (!isnan(r.light) && r.light < 10) cur = Mood::SLEEPY;
  else if (!quietArmed) cur = Mood::LONELY;
  else cur = Mood::HAPPY;

  return visitStarted;
}

Mood current() { return cur; }
uint32_t lastPresenceMs() { return lastPresence; }

} // namespace mood
#endif
