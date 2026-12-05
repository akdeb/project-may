#ifdef SPROUT
#include "SproutSensors.h"
#include "SproutConfig.h"
#include <DHT.h>

namespace {
DHT *dht = nullptr;
float soilEma = -1, lightEma = -1;
float lastTemp = NAN, lastHum = NAN;
uint32_t lastDht = 0, lastLog = 0;

float mapPct(float raw, float lo, float hi) {
  return constrain((raw - lo) * 100.0f / (hi - lo), 0.0f, 100.0f);
}

// HC-SR04: 10 us trigger, echo high time = round trip. 25 ms timeout ~ 4 m.
float readUltrasonicCm() {
  if (PIN_US_TRIG < 0 || PIN_US_ECHO < 0) return NAN;
  digitalWrite(PIN_US_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_US_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_US_TRIG, LOW);
  unsigned long us = pulseIn(PIN_US_ECHO, HIGH, 25000);
  return us ? us / 58.0f : NAN;
}
} // namespace

namespace sensors {

void begin() {
  analogReadResolution(12);
  if (PIN_SOIL >= 0) analogSetPinAttenuation(PIN_SOIL, ADC_11db);
  if (PIN_LDR >= 0) analogSetPinAttenuation(PIN_LDR, ADC_11db);
  if (PIN_PIR >= 0) pinMode(PIN_PIR, INPUT);
  if (PIN_US_TRIG >= 0) pinMode(PIN_US_TRIG, OUTPUT);
  if (PIN_US_ECHO >= 0) pinMode(PIN_US_ECHO, INPUT);
  if (PIN_DHT >= 0) {
    dht = new DHT(PIN_DHT, SPROUT_DHT_TYPE);
    dht->begin();
  }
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

  if (dht && now - lastDht >= 2000) { // DHT22 can't be read faster than every 2 s
    lastDht = now;
    float t = dht->readTemperature(), h = dht->readHumidity();
    if (!isnan(t)) lastTemp = t;
    if (!isnan(h)) lastHum = h;
  }
  r.temp_c = lastTemp;
  r.humidity = lastHum;

  r.distance_cm = readUltrasonicCm();
  r.pir = PIN_PIR >= 0 && digitalRead(PIN_PIR) == HIGH;
  r.presence = r.pir || (!isnan(r.distance_cm) && r.distance_cm < NEAR_CM);

  if (PIN_LDR >= 0) {
    int raw = analogRead(PIN_LDR);
    lightEma = lightEma < 0 ? raw : lightEma * 0.8f + raw * 0.2f;
    r.light = mapPct(lightEma, LDR_DARK_RAW, LDR_BRIGHT_RAW);
  }

  if (now - lastLog >= 3000) {
    lastLog = now;
    Serial.printf("[Sprout] soil raw=%d moisture=%.0f%% temp=%.1fC hum=%.0f%% dist=%.0fcm pir=%d light=%.0f%%\n",
                  r.soil_raw, r.moisture, r.temp_c, r.humidity, r.distance_cm, r.pir, r.light);
  }
  return r;
}

} // namespace sensors
#endif
