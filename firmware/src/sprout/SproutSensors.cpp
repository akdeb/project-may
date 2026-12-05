#ifdef SPROUT
#include "SproutSensors.h"
#include "SproutConfig.h"
#include "SproutThermal.h"

namespace {
float soilEma = -1, lightEma = -1;
float lastTemp = NAN, lastHum = NAN;
uint32_t lastDht = 0, lastLog = 0;
bool thermalOk = false;

float mapPct(float raw, float lo, float hi) {
  return constrain((raw - lo) * 100.0f / (hi - lo), 0.0f, 100.0f);
}

// DHT22/DHT11, read by hand with interrupts left ON. (The Adafruit library switches interrupts off for
// ~5 ms per read: on core 0 next to WiFi/TLS that tripped the interrupt watchdog and rebooted the board
// mid-chat.) If an interrupt disturbs the timing, the checksum fails and the last good value is kept.
int32_t waitLevel(int level, uint32_t timeout_us) {
  uint32_t t0 = micros();
  while (digitalRead(PIN_DHT) != level)
    if (micros() - t0 > timeout_us) return -1;
  return int32_t(micros() - t0);
}

bool readDht(float &temp, float &hum) {
  uint8_t d[5] = {0};
  pinMode(PIN_DHT, OUTPUT);
  digitalWrite(PIN_DHT, LOW);
  vTaskDelay(pdMS_TO_TICKS(DHT_MODEL == 11 ? 20 : 2)); // start signal
  digitalWrite(PIN_DHT, HIGH);
  delayMicroseconds(30);
  pinMode(PIN_DHT, INPUT_PULLUP);
  // sensor answers: ~80 us low, ~80 us high, then 40 bits
  if (waitLevel(LOW, 120) < 0 || waitLevel(HIGH, 120) < 0 || waitLevel(LOW, 120) < 0) return false;
  for (int i = 0; i < 40; i++) {
    if (waitLevel(HIGH, 100) < 0) return false;    // 50 us low before each bit
    int32_t high = waitLevel(LOW, 120);            // ~27 us = 0, ~70 us = 1
    if (high < 0) return false;
    d[i / 8] = (d[i / 8] << 1) | (high > 45 ? 1 : 0);
  }
  if (uint8_t(d[0] + d[1] + d[2] + d[3]) != d[4]) return false;
  if (DHT_MODEL == 11) {
    hum = d[0];
    temp = d[2] + d[3] / 10.0f;
  } else {
    hum = ((d[0] << 8) | d[1]) / 10.0f;
    temp = (((d[2] & 0x7f) << 8) | d[3]) / 10.0f * ((d[2] & 0x80) ? -1 : 1);
  }
  return hum >= 0 && hum <= 100 && temp > -40 && temp < 80;
}

// HC-SR04: 10 us trigger, echo high time = round trip. 25 ms timeout ~ 4 m.
int usTrig = PIN_US_TRIG, usEcho = PIN_US_ECHO; // swapped at boot if the wires are the other way round

float pingCm(int trig, int echo) {
  pinMode(trig, OUTPUT);
  pinMode(echo, INPUT);
  digitalWrite(trig, LOW);
  delayMicroseconds(2);
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  unsigned long us = pulseIn(echo, HIGH, 25000);
  return us ? us / 58.0f : NAN;
}

float readUltrasonicCm() {
  if (usTrig < 0 || usEcho < 0) return NAN;
  return pingCm(usTrig, usEcho);
}

// Boot check: which way round answers? No echo either way = no 5 V on the module (headers are 3V3 only).
void probeUltrasonic() {
  if (PIN_US_TRIG < 0 || PIN_US_ECHO < 0) return;
  int ok = 0, swapped = 0;
  for (int i = 0; i < 5; i++) {
    if (!isnan(pingCm(PIN_US_TRIG, PIN_US_ECHO))) ok++;
    delay(30);
    if (!isnan(pingCm(PIN_US_ECHO, PIN_US_TRIG))) swapped++;
    delay(30);
  }
  if (swapped > ok) { usTrig = PIN_US_ECHO; usEcho = PIN_US_TRIG; }
  Serial.printf("[Sprout] ultrasonic: %d/5 echoes as wired (trig IO%d, echo IO%d), %d/5 swapped -> %s\n", ok,
                PIN_US_TRIG, PIN_US_ECHO, swapped,
                ok || swapped ? (swapped > ok ? "using swapped pins" : "OK")
                              : "NO ECHO: give the HC-SR04 5 V (the headers only have 3V3) or use an HC-SR04P");
}
} // namespace

namespace sensors {

void begin() {
  analogReadResolution(12);
  if (PIN_SOIL >= 0) analogSetPinAttenuation(PIN_SOIL, ADC_11db);
  if (PIN_LDR >= 0) analogSetPinAttenuation(PIN_LDR, ADC_11db);
  if (PIN_PIR >= 0) pinMode(PIN_PIR, INPUT);
  if (PIN_SOIL_D0 >= 0) pinMode(PIN_SOIL_D0, INPUT);
  probeUltrasonic();
  if (PIN_DHT >= 0) pinMode(PIN_DHT, INPUT_PULLUP);
  thermalOk = thermal::begin();
  Serial.printf("[Sprout] sensors: soil=%d dht=%d pir=%d us=%d/%d ldr=%d\n", PIN_SOIL, PIN_DHT, PIN_PIR,
                PIN_US_TRIG, PIN_US_ECHO, PIN_LDR);
}

SproutReading read() {
  SproutReading r;
  uint32_t now = millis();
  r.at_ms = now;

  if (PIN_SOIL >= 0) {
    int raw = analogRead(PIN_SOIL);
    soilEma = soilEma < 0 ? raw : soilEma * 0.7f + raw * 0.3f;
    r.soil_raw = int(soilEma);
    r.moisture = mapPct(soilEma, SOIL_DRY_RAW, SOIL_WET_RAW);
  }
  r.soil_wet = PIN_SOIL_D0 >= 0 && digitalRead(PIN_SOIL_D0) == LOW; // module pulls D0 low when wet

  if (PIN_DHT >= 0 && now - lastDht >= 2000) { // DHT22 can't be read faster than every 2 s
    lastDht = now;
    float t, h;
    if (readDht(t, h)) { lastTemp = t; lastHum = h; }
  }
  r.temp_c = lastTemp;
  r.humidity = lastHum;

  r.distance_cm = readUltrasonicCm();
  r.pir = PIN_PIR >= 0 && digitalRead(PIN_PIR) == HIGH;
  if (thermalOk) {
    thermal::Frame f = thermal::read();
    r.warm_body = f.person;
    r.look = f.look;
    r.hottest_c = f.hottest_c;
  }
  r.presence = r.pir || r.warm_body || (!isnan(r.distance_cm) && r.distance_cm < NEAR_CM);

  if (PIN_LDR >= 0) {
    int raw = analogRead(PIN_LDR);
    lightEma = lightEma < 0 ? raw : lightEma * 0.8f + raw * 0.2f;
    r.light = mapPct(lightEma, LDR_DARK_RAW, LDR_BRIGHT_RAW);
  }

  if (now - lastLog >= 3000) {
    lastLog = now;
    Serial.printf("[Sprout] soil raw=%d moisture=%.0f%% d0_wet=%d | temp=%.1fC hum=%.0f%% | warm_body=%d (hottest %.1fC, look %+.1f) present=%d | heap %u (low %u)\n",
                  r.soil_raw, r.moisture, r.soil_wet, r.temp_c, r.humidity, r.warm_body, r.hottest_c, r.look, r.presence,
                  unsigned(heap_caps_get_free_size(MALLOC_CAP_INTERNAL)), unsigned(heap_caps_get_minimum_free_size(MALLOC_CAP_INTERNAL)));
  }
  return r;
}

} // namespace sensors
#endif
