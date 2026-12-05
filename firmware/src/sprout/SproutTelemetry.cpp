#ifdef SPROUT
#include "SproutTelemetry.h"
#include "SproutConfig.h"
#include "secrets.h"
#include "Sprout.h"
#include "SproutThermal.h"
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>

namespace {
QueueHandle_t eventQ;
SemaphoreHandle_t latestMutex;
SproutReading latest;
bool haveLatest = false;

// JSON number or null
void num(String &s, const char *key, float v, bool comma = true) {
  s += '"';
  s += key;
  s += "\":";
  s += isnan(v) ? String("null") : String(v, 1);
  if (comma) s += ',';
}

bool post(const String &body) {
  const String url = String(SUPABASE_URL) + "/rest/v1/rpc/sprout_ingest";
  HTTPClient http;
  WiFiClientSecure tls;
  WiFiClient plain;
  if (url.startsWith("https://")) {
    tls.setInsecure(); // hackathon: skip CA pinning. Pin Supabase's CA before shipping.
    http.begin(tls, url);
  } else {
    http.begin(plain, url);
  }
  http.setTimeout(8000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_ANON_KEY);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_ANON_KEY);
  int code = http.POST(body);
  if (code != 200) Serial.printf("[Sprout] ingest HTTP %d: %s\n", code, http.getString().c_str());
  http.end();
  return code == 200;
}

void uploadTask(void *) {
  uint32_t lastReading = 0;
  SproutEvent pending[8];
  int nPending = 0;
  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(500));
    SproutEvent e;
    while (nPending < 8 && xQueueReceive(eventQ, &e, 0) == pdTRUE) pending[nPending++] = e;

    // While talking, readings can wait (30 s): every upload is a TLS handshake competing with the voice.
    bool readingDue = millis() - lastReading >= (sproutVoiceActive() ? 30000u : READING_INTERVAL_MS);
    if (!nPending && !readingDue) continue;
    if (WiFi.status() != WL_CONNECTED) continue; // keep the events until we're back online

    String body = "{\"p_device_key\":\"" SPROUT_DEVICE_KEY "\",\"p_reading\":";
    xSemaphoreTake(latestMutex, portMAX_DELAY);
    SproutReading r = latest;
    bool have = haveLatest;
    xSemaphoreGive(latestMutex);
    if (readingDue && have) {
      body += '{';
      num(body, "moisture", r.moisture);
      num(body, "temp_c", r.temp_c);
      num(body, "humidity", r.humidity);
      num(body, "distance_cm", r.distance_cm);
      num(body, "light", r.light);
      body += "\"presence\":";
      body += r.presence ? "true" : "false";
      body += '}';
    } else {
      body += "null";
    }
    body += ",\"p_events\":[";
    for (int i = 0; i < nPending; i++) {
      if (i) body += ',';
      body += "{\"kind\":\"";
      body += pending[i].kind;
      body += "\",\"detail\":";
      body += pending[i].detail;
      body += '}';
    }
    body += "]}";

    if (post(body)) {
      nPending = 0;
      if (readingDue) lastReading = millis();
    } else {
      vTaskDelay(pdMS_TO_TICKS(5000)); // back off, retry with the same events
    }
  }
}
// Live heat-map for the app: while no chat is open, post the 8x8 grid to the server about once a second
// on one kept-alive connection. (During a chat the grid rides in the voice socket's sensor frames instead.)
void thermalTask(void *) {
  const String url = String(VOICE_TLS ? "https://" : "http://") + VOICE_HOST + ":" + String(VOICE_PORT) + "/thermal";
  WiFiClientSecure tls;
  WiFiClient plain;
  tls.setInsecure(); // hackathon: no CA pinning
  HTTPClient http;
  http.setReuse(true);
  int16_t g[64];
  uint32_t fails = 0;
  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(THERMAL_FEED_MS));
    if (sproutVoiceActive()) {
      // A chat needs the memory: drop our TLS connection now (the grid rides in the voice socket meanwhile).
      if (http.connected() || tls.connected()) { http.end(); tls.stop(); }
      continue;
    }
    if (WiFi.status() != WL_CONNECTED || !thermal::latestGrid(g)) continue;
    String body = "{\"grid\":[";
    for (int i = 0; i < 64; i++) { if (i) body += ','; body += g[i]; }
    body += "]}";
    if (VOICE_TLS) http.begin(tls, url); else http.begin(plain, url);
    http.setTimeout(4000);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("Authorization", "Bearer " SPROUT_DEVICE_KEY);
    int code = http.POST(body);
    if (code != 200) {
      if (fails++ % 20 == 0) Serial.printf("[Sprout] thermal feed HTTP %d\n", code);
      http.end();
      vTaskDelay(pdMS_TO_TICKS(3000));
    } else {
      if (fails) Serial.println("[Sprout] thermal feed back");
      fails = 0;
      http.getString(); // drain so the connection can be reused
    }
  }
}
} // namespace

namespace telemetry {

void begin() {
  eventQ = xQueueCreate(16, sizeof(SproutEvent));
  latestMutex = xSemaphoreCreateMutex();
  // Core 0 with the network stack, low priority: uploads can wait, audio can't.
  xTaskCreatePinnedToCore(uploadTask, "Sprout Upload", 8192, nullptr, 1, nullptr, 0);
  if (THERMAL_FEED_MS > 0) xTaskCreatePinnedToCore(thermalTask, "Sprout Heat-map", 8192, nullptr, 1, nullptr, 0);
}

void queueEvent(const SproutEvent &e) { xQueueSend(eventQ, &e, 0); }

void setLatest(const SproutReading &r) {
  xSemaphoreTake(latestMutex, portMAX_DELAY);
  latest = r;
  haveLatest = true;
  xSemaphoreGive(latestMutex);
}

} // namespace telemetry
#endif
