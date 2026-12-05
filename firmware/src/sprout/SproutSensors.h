#pragma once
// All of Sprout's sensors, read by one task (sproutSensorTask in Sprout.cpp).
// A value is NAN (or presence=false) when that sensor isn't fitted or didn't answer.
#include <Arduino.h>

struct SproutReading {
  uint32_t at_ms = 0;
  float moisture = NAN;     // 0 (dry) .. 100 (soaked)
  int soil_raw = -1;
  float temp_c = NAN;
  float humidity = NAN;
  float distance_cm = NAN;  // ultrasonic, nearest object
  bool pir = false;         // PIR motion
  bool presence = false;    // pir || distance < NEAR_CM
  float light = NAN;        // 0 (dark) .. 100 (bright)
};

namespace sensors {
void begin();
// Call every ~200 ms. Slow sensors (DHT: 2 s) keep their last value between reads.
SproutReading read();
} // namespace sensors
