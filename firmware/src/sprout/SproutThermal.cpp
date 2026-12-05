#ifdef SPROUT
#include "SproutThermal.h"
#include "SproutConfig.h"
#include <Adafruit_AMG88xx.h>
#include <Wire.h>
#include <algorithm>

namespace {
Adafruit_AMG88xx amg;
bool ok = false;
int16_t grid[64];          // newest frame, tenths of a degree
volatile bool haveGrid = false;
} // namespace

namespace thermal {

bool begin() {
  if (PIN_THERMAL_A < 0 || PIN_THERMAL_B < 0) return false;
  const int orders[2][2] = {{PIN_THERMAL_B, PIN_THERMAL_A}, {PIN_THERMAL_A, PIN_THERMAL_B}};
  for (auto &o : orders) {
    Wire1.end();
    Wire1.begin(o[0], o[1], 400000);
    for (uint8_t a : {0x69, 0x68}) {
      Wire1.beginTransmission(a);
      if (Wire1.endTransmission() == 0 && amg.begin(a, &Wire1)) {
        Serial.printf("[Sprout] thermal: AMG8833 at 0x%02x, SDA IO%d SCL IO%d\n", a, o[0], o[1]);
        return ok = true;
      }
    }
  }
  Serial.println("[Sprout] thermal: no AMG8833 on IO8/IO9");
  return ok = false;
}

Frame read() {
  Frame f;
  if (!ok) return f;
  float px[64], sorted[64];
  amg.readPixels(px);
  for (int i = 0; i < 64; i++) grid[i] = int16_t(px[i] * 10.0f);
  haveGrid = true;
  memcpy(sorted, px, sizeof sorted);
  std::sort(sorted, sorted + 64);
  float bg = sorted[16], w = 0, c = 0;
  for (int i = 0; i < 64; i++) {
    float v = px[i] - bg - THERMAL_WARM_C; // warmer than the room: a person (or a cup of tea)
    if (v > 0) { w += v; c += v * ((THERMAL_LOOK_ROWS ? i / 8 : i % 8) - 3.5f) / 3.5f; }
  }
  f.ok = true;
  f.room_c = bg;
  f.hottest_c = sorted[63];
  f.person = w > 2.0f;
  f.look = f.person ? constrain(THERMAL_LOOK_SIGN * c / w, -1.0f, 1.0f) : 0.0f;
  return f;
}

bool latestGrid(int16_t out[64]) {
  if (!haveGrid) return false;
  memcpy(out, grid, sizeof grid); // 16-bit values: a frame torn mid-copy is still fine for a heat-map
  return true;
}

} // namespace thermal
#endif
