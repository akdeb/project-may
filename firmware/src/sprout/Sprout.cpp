#ifdef SPROUT
#include "Sprout.h"
#include "SproutConfig.h"
#include "SproutFace.h"
#include "SproutMood.h"
#include "SproutSensors.h"
#include "SproutServo.h"
#include "SproutTelemetry.h"
#include "SproutThermal.h"
#include "secrets.h"
#include "Audio.h"
#include "Config.h"
#include <WiFi.h>

namespace {
// ---- voice session state (flags are set from any task, acted on in sproutNetworkTick) ----
volatile bool voiceOn = false;
volatile bool stopRequested = false;
volatile bool wsEverConnected = false;
volatile uint32_t voiceStartedAt = 0, lastVoiceActivity = 0;
uint32_t lastAutoGreet = 0;
const char *volatile stopReason = "";

// ---- sensor snapshot for live frames ----
SemaphoreHandle_t readingMutex;
SproutReading latest;
QueueHandle_t wsEventQ; // events to forward to the voice server during a chat

void onEvent(const SproutEvent &e) {
  telemetry::queueEvent(e);
  if (voiceOn) xQueueSend(wsEventQ, &e, 0);
  // The body reacts on its own, chat or not (the voice server may add moves of its own).
  if (!strcmp(e.kind, "watered")) { faceShow("love", 5000); leaves::play("perk"); }
  if (!strcmp(e.kind, "overwatered")) { faceShow("shocked", 4000); leaves::play("shiver"); }
  if (!strcmp(e.kind, "cold")) leaves::play("shiver");
  if (!strcmp(e.kind, "thirsty") || !strcmp(e.kind, "quiet")) leaves::play("droop");
}

void sensorTask(void *) {
  for (;;) {
    SproutReading r = sensors::read();
    bool visit = mood::update(r, onEvent);
    faceSetReading(r, moodName(mood::current()));
    telemetry::setLatest(r);
    xSemaphoreTake(readingMutex, portMAX_DELAY);
    latest = r;
    xSemaphoreGive(readingMutex);

    if (visit && AUTO_GREET && !voiceOn && (lastAutoGreet == 0 || millis() - lastAutoGreet > AUTO_GREET_COOLDOWN_MS)) {
      lastAutoGreet = millis();
      sproutStartVoice("someone walked up");
    }
    vTaskDelay(pdMS_TO_TICKS(200));
  }
}

void addNum(JsonDocument &d, const char *k, float v) {
  if (!isnan(v)) d[k] = roundf(v * 10) / 10;
}

void endNow() { // caller holds wsMutex
  stopRequested = false;
  if (!voiceOn) return;
  voiceOn = false;
  Serial.printf("[Sprout] voice off (%s)\n", stopReason);
  if (webSocket.isConnected()) webSocket.disconnect();
  deviceState = IDLE;
  scheduleListeningRestart = false;
  faceVoiceEnded();
  xQueueReset(wsEventQ);
}
} // namespace

void sproutSetup() {
  readingMutex = xSemaphoreCreateMutex();
  wsEventQ = xQueueCreate(8, sizeof(SproutEvent));
  authTokenGlobal = SPROUT_DEVICE_KEY; // the voice server looks the plant up by this key
  sensors::begin();
  leaves::begin();
  faceSetup();
  telemetry::begin();
  SproutEvent boot{};
  strlcpy(boot.kind, "boot", sizeof boot.kind);
  strlcpy(boot.detail, "{}", sizeof boot.detail);
  telemetry::queueEvent(boot);
  // Core 0, low priority: pulseIn() busy-waits up to 25 ms, keep it off the audio core.
  xTaskCreatePinnedToCore(sensorTask, "Sprout Sensors", 4096, nullptr, 1, nullptr, 0);
  // Core 1 below the audio tasks (3-5), as in ElatoAI's plant demo.
  xTaskCreatePinnedToCore(faceDisplayTask, "Sprout Face", 6144, nullptr, 2, nullptr, 1);
}

bool sproutVoiceActive() { return voiceOn; }

void sproutStartVoice(const char *why) {
  if (voiceOn || WiFi.status() != WL_CONNECTED) return;
  Serial.printf("[Sprout] voice on (%s)\n", why);
  wsEverConnected = false;
  voiceStartedAt = lastVoiceActivity = millis();
  voiceOn = true; // sproutNetworkTick starts calling webSocket.loop(), which connects
}

void sproutEndVoice(const char *why) {
  stopReason = why;
  stopRequested = true;
}

void sproutOnWsConnected() {
  wsEverConnected = true;
  lastVoiceActivity = millis();
}

void sproutOnWsDisconnected() {
  // The server hung up (or the link dropped mid-chat): don't redial, that would greet again.
  if (voiceOn && wsEverConnected) sproutEndVoice("socket closed");
}

bool sproutHandleServerMessage(const String &msg, JsonDocument &doc) {
  lastVoiceActivity = millis();
  if (msg == "ACTION") { // {"type":"server","msg":"ACTION","name":"wave"}: from Gemini, NeuDecide or OpenAI
    const char *name = doc["name"] | "";
    if (!leaves::play(name)) Serial.printf("[Sprout] unknown action %s\n", name);
    return true;
  }
  return faceHandleServerMessage(msg, doc);
}

void sproutNetworkTick() {
  static bool txSet = false;
  if (!txSet && WiFi.status() == WL_CONNECTED) {
    txSet = true;
    WiFi.setTxPower(WIFI_POWER_11dBm); // smaller current spikes on the 3V3 rail the servos share
    Serial.println("[Sprout] WiFi TX power 11 dBm");
  }
  if (stopRequested) endNow();
  if (!voiceOn) return;

  webSocket.loop();
  const uint32_t now = millis();
  if (!webSocket.isConnected()) {
    if (!wsEverConnected && now - voiceStartedAt > VOICE_CONNECT_TIMEOUT_MS) {
      stopReason = "voice server unreachable";
      endNow();
    }
    return;
  }

  if (deviceState == SPEAKING || deviceState == PROCESSING) lastVoiceActivity = now;
  if (now - lastVoiceActivity > VOICE_IDLE_END_MS) { stopReason = "quiet"; endNow(); return; }
  if (now - voiceStartedAt > VOICE_MAX_MS) { stopReason = "max length"; endNow(); return; }

  // Live sensor frame: voice-server/models/pipeline/tools/sprout.ts onSensor()
  static uint32_t lastFrame = 0;
  if (now - lastFrame >= LIVE_FRAME_MS) {
    lastFrame = now;
    xSemaphoreTake(readingMutex, portMAX_DELAY);
    SproutReading r = latest;
    xSemaphoreGive(readingMutex);
    JsonDocument d;
    d["type"] = "sensor";
    addNum(d, "moisture", r.moisture);
    addNum(d, "temp_c", r.temp_c);
    addNum(d, "humidity", r.humidity);
    addNum(d, "distance_cm", r.distance_cm);
    addNum(d, "light", r.light);
    d["presence"] = r.presence;
    d["warm_body"] = r.warm_body;
    if (PIN_SOIL_D0 >= 0) d["wet"] = r.soil_wet;
    int16_t g[64];
    if (thermal::latestGrid(g)) { // the app's live heat-map keeps flowing during a chat
      JsonArray arr = d["grid"].to<JsonArray>();
      for (int i = 0; i < 64; i++) arr.add(g[i]);
    }
    String out;
    serializeJson(d, out);
    webSocket.sendTXT(out);
  }

  // Events: sprout.ts onEvent() -> spoken reactions ("Ahh, much better!")
  SproutEvent e;
  while (xQueueReceive(wsEventQ, &e, 0) == pdTRUE) {
    String out = String("{\"type\":\"event\",\"kind\":\"") + e.kind + "\",\"detail\":" + e.detail + "}";
    webSocket.sendTXT(out);
  }
}
#endif
