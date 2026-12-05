#ifdef SPROUT
// Sprout's face on the 128x64 OLED. Adapted from ElatoAI's PlantDemo (same board, same I2C bus).
// Always two expressive eyes, full screen, like the robot: they blink, follow the person (thermal camera),
// open wider while listening, bob while talking, and change with Sprout's mood or the voice's set_face.
#include "SproutFace.h"
#include "Sprout.h"
#include "Audio.h"
#include "Config.h"
#include <WiFi.h>
#include <U8g2lib.h>
#include <Wire.h>

// CodecBoard's lock for the shared I2C bus (codecs + TCA9555 amp switch).
extern SemaphoreHandle_t i2cMutex;
// The OLED does NOT take i2cMutex: Wire already makes each transaction atomic, and a
// stuck OLED write must never keep the amp switch (TCA9555) or shutdown waiting.
// Only the one-time setup (scan + begin) and the bus recovery take the codec lock.
static bool busHeld = false;
static void busLock() { busHeld = i2cMutex && xSemaphoreTake(i2cMutex, pdMS_TO_TICKS(200)) == pdTRUE; }
static void busUnlock() { if (busHeld) { busHeld = false; xSemaphoreGive(i2cMutex); } }

#ifndef SPROUT_OLED_SDA
#ifdef ELATO_BOARD_VOICE_V1
#define SPROUT_OLED_SDA I2C_SDA_PIN   // shares the codec bus (0x18/0x20/0x40); OLED is 0x3C
#define SPROUT_OLED_SCL I2C_SCL_PIN
#else
#error "Set SPROUT_OLED_SDA / SPROUT_OLED_SCL for this board"
#endif
#endif

// U8g2 only draws (fonts, ellipses) into its 1 KB buffer; it never touches the bus.
// Its full-buffer layout (8 pages x 128 column bytes) is the SSD1306's own, so frames
// are copied into the Adafruit driver, which does the I2C the same way gta-aquaworld's
// npc_voice does on this board: begin() after the codecs, reusing their Wire.
#include <Adafruit_SSD1306.h>
static U8G2_SSD1306_128X64_NONAME_F_HW_I2C oled(U8G2_R0, U8X8_PIN_NONE, SPROUT_OLED_SCL, SPROUT_OLED_SDA);
static Adafruit_SSD1306 panel(128, 64, &Wire, -1);
static bool panelOk = false;

// ---------------- shared state (networkTask writes, display task reads) ----------------
enum Face : uint8_t { FACE_HAPPY, FACE_THIRSTY, FACE_SHOCKED, FACE_LOVE, FACE_SLEEPY, FACE_ANNOYED,
                      FACE_COLD, FACE_HOT, FACE_LONELY };

static SemaphoreHandle_t stateMutex;
static constexpr size_t CAPTION_MAX = 480;
static char caption[CAPTION_MAX + 1] = "";
static bool captionIsUser = false;
static Face baseFace = FACE_HAPPY;
static bool serverBase = false; // the voice server set the base face this chat
static Face holdFace = FACE_HAPPY;
static unsigned long holdUntil = 0;
static SproutReading reading;   // newest sensor values, for the idle panel
static Face moodFace = FACE_HAPPY;
float faceLook = 0; // smoothed thermal look, -1..1

static Face parseFace(const char *s) {
  if (!s) return FACE_HAPPY;
  if (!strcmp(s, "thirsty")) return FACE_THIRSTY;
  if (!strcmp(s, "shocked")) return FACE_SHOCKED;
  if (!strcmp(s, "love")) return FACE_LOVE;
  if (!strcmp(s, "sleepy")) return FACE_SLEEPY;
  if (!strcmp(s, "annoyed")) return FACE_ANNOYED;
  if (!strcmp(s, "cold")) return FACE_COLD;
  if (!strcmp(s, "hot")) return FACE_HOT;
  if (!strcmp(s, "lonely")) return FACE_LONELY;
  return FACE_HAPPY;
}

// Keeps the tail when the caption overflows.
static void appendCaption(const char *text) {
  size_t cur = strlen(caption), add = strlen(text);
  size_t need = cur + (cur ? 1 : 0) + add;
  if (need > CAPTION_MAX) {
    size_t drop = need - CAPTION_MAX;
    if (drop >= cur) { cur = 0; caption[0] = 0; }
    else { memmove(caption, caption + drop, cur - drop + 1); cur -= drop; }
  }
  if (cur) strncat(caption, " ", CAPTION_MAX - strlen(caption));
  strncat(caption, text, CAPTION_MAX - strlen(caption));
}

bool faceHandleServerMessage(const String &msg, JsonDocument &doc) {
  bool user = msg == "TRANSCRIPT.USER";
  if (user || msg == "TRANSCRIPT.AGENT") {
    const char *text = doc["text"] | "";
    xSemaphoreTake(stateMutex, portMAX_DELAY);
    if (user) {
      // STT partials are cumulative within a turn: replace, don't append.
      strncpy(caption, text, CAPTION_MAX);
      caption[CAPTION_MAX] = 0;
    } else {
      if (captionIsUser) caption[0] = 0;
      appendCaption(text);
    }
    captionIsUser = user;
    xSemaphoreGive(stateMutex);
    return true;
  }
  if (msg == "FACE") {
    Face f = parseFace(doc["face"] | "happy");
    uint32_t hold = doc["hold_ms"] | 0;
    xSemaphoreTake(stateMutex, portMAX_DELAY);
    if (hold) { holdFace = f; holdUntil = millis() + hold; }
    else { baseFace = f; serverBase = true; }
    xSemaphoreGive(stateMutex);
    return true;
  }
  return false;
}

// ---------------- inputs from Sprout.cpp ----------------
void faceSetup() { stateMutex = xSemaphoreCreateMutex(); }

void faceSetReading(const SproutReading &r, const char *mood) {
  xSemaphoreTake(stateMutex, portMAX_DELAY);
  reading = r;
  moodFace = parseFace(mood);
  faceLook += (r.look - faceLook) * 0.3f;
  xSemaphoreGive(stateMutex);
}

void faceShow(const char *face, uint32_t holdMs) {
  xSemaphoreTake(stateMutex, portMAX_DELAY);
  holdFace = parseFace(face);
  holdUntil = millis() + holdMs;
  xSemaphoreGive(stateMutex);
}

void faceVoiceEnded() {
  xSemaphoreTake(stateMutex, portMAX_DELAY);
  serverBase = false;
  caption[0] = 0;
  captionIsUser = false;
  xSemaphoreGive(stateMutex);
}

// ---------------- drawing: two expressive eyes, full screen (as on the robot) ----------------
static constexpr int EYE_W = 34, EYE_H = 38, EYE_GAP = 52; // centre to centre
static uint32_t nextBlink = 3000;

static void heart(int cx, int cy, int r) {
  oled.drawDisc(cx - r / 2, cy - r / 4, r / 2 + 1);
  oled.drawDisc(cx + r / 2, cy - r / 4, r / 2 + 1);
  oled.drawTriangle(cx - r - 1, cy, cx + r + 1, cy, cx, cy + r + 2);
}

// One eye. `outer` is the x of the edge away from the nose, `inner` the edge next to it.
static void eye(int cx, int cy, int w, int h, Face e, bool archHappy, bool left, float t) {
  int x = cx - w / 2, y = cy - h / 2;
  int outer = left ? x - 1 : x + w, inner = left ? x + w : x - 1;
  switch (e) {
  case FACE_SHOCKED:
    oled.drawDisc(cx, cy, max(3, min(w, h) / 2 + 3));
    oled.setDrawColor(0); oled.drawDisc(cx, cy, max(1, min(w, h) / 6)); oled.setDrawColor(1); // tiny pupil
    return;
  case FACE_LOVE:
    heart(cx, cy - 2, w / 2);
    return;
  case FACE_COLD: { // squeezed shut: > <, shivering
    int j = (int(t * 25) & 1) ? 1 : -1, d = left ? 1 : -1;
    for (int k = -2; k <= 2; k++) {
      oled.drawLine(cx - d * 12 + j, cy - 10 + k, cx + d * 10 + j, cy + k);
      oled.drawLine(cx + d * 10 + j, cy + k, cx - d * 12 + j, cy + 10 + k);
    }
    return;
  }
  default: break;
  }
  oled.drawRBox(x, y, w, max(2, h), min(8, max(1, h / 2 - 1)));
  oled.setDrawColor(0);
  if (archHappy) oled.drawDisc(cx, y + h + h / 4, w * 3 / 4);                       // ^ ^
  if (e == FACE_THIRSTY || e == FACE_HOT || e == FACE_LONELY)                        // sad brows
    oled.drawTriangle(outer, y - 1, outer, y + h / 2, inner, y - 1);
  if (e == FACE_ANNOYED) oled.drawTriangle(inner, y - 1, inner, y + h / 2, outer, y - 1); // angry
  oled.setDrawColor(1);
}

static void drawEyes(Face f, bool held, bool talking, bool listening, uint32_t now) {
  float t = now / 1000.0f;
  // blink every 2.5 to 6 s, 160 ms long
  float open = 1.0f;
  if (now >= nextBlink) {
    uint32_t b = now - nextBlink;
    if (b < 160) open = 1.0f - sinf(PI * b / 160.0f);
    else nextBlink = now + random(2500, 6000);
  }
  int cy = 32 + (talking ? int(roundf(2.0f * sinf(t * 11.0f))) : 0); // bob while speaking
  int dx = int(constrain(faceLook, -1.0f, 1.0f) * 16);             // look at the warm body
  bool arch = f == FACE_HAPPY;                                      // happy is always smiling eyes: ^ ^
  (void)held;
  for (int side = 0; side < 2; side++) {
    bool left = side == 0;
    int cx = 64 + dx + (left ? -EYE_GAP / 2 : EYE_GAP / 2);
    int h = EYE_H + (listening ? 4 : 0);
    if (f == FACE_SLEEPY) h = 6;
    if (f == FACE_LONELY) h = EYE_H - 8;
    h = max(2, int(h * open));
    Face e = (open < 0.5f && f != FACE_SLEEPY) ? FACE_HAPPY : f; // mid-blink everything is a lid
    eye(cx, cy, EYE_W, h, e, arch && open >= 0.5f, left, t);
  }
}

// Unjams the shared bus: a slave left holding SDA low after an aborted transfer is
// clocked out with 9 SCL pulses and a STOP, then Wire is restarted. Caller holds busLock.
static void busRecover() {
  Serial.println("[Sprout] I2C bus stuck, recovering");
  Wire.end();
  pinMode(SPROUT_OLED_SDA, INPUT_PULLUP);
  pinMode(SPROUT_OLED_SCL, OUTPUT_OPEN_DRAIN);
  for (int i = 0; i < 9 && digitalRead(SPROUT_OLED_SDA) == LOW; i++) {
    digitalWrite(SPROUT_OLED_SCL, LOW); delayMicroseconds(10);
    digitalWrite(SPROUT_OLED_SCL, HIGH); delayMicroseconds(10);
  }
  pinMode(SPROUT_OLED_SDA, OUTPUT_OPEN_DRAIN);              // STOP: SDA low -> high while SCL high
  digitalWrite(SPROUT_OLED_SDA, LOW); delayMicroseconds(10);
  digitalWrite(SPROUT_OLED_SCL, HIGH); delayMicroseconds(10);
  digitalWrite(SPROUT_OLED_SDA, HIGH); delayMicroseconds(10);
  Wire.begin(SPROUT_OLED_SDA, SPROUT_OLED_SCL, 100000);
  Wire.setTimeOut(50);
}

static bool busHealthy() {
  Wire.beginTransmission(0x20); // TCA9555: the amp switch must always answer
  return Wire.endTransmission() == 0;
}

// Pushes the drawn frame to the panel, only when it changed.
static void pushChanges() {
  static uint8_t prev[1024];
  static bool primed = false;
  if (!panelOk) return;
  uint8_t *buf = oled.getBufferPtr();
  if (primed && !memcmp(buf, prev, sizeof(prev))) return;
  memcpy(prev, buf, sizeof(prev));
  primed = true;
  memcpy(panel.getBuffer(), buf, sizeof(prev));
  panel.display();
}

void faceDisplayOff() {
  if (!panelOk) return;
  panel.clearDisplay();
  panel.display();
  panel.ssd1306_command(SSD1306_DISPLAYOFF);
}

void faceDisplayTask(void *parameter) {
  // Let the codec init on the shared bus finish first.
  vTaskDelay(pdMS_TO_TICKS(1500));
  for (int pass = 0; pass < 3; pass++) {   // repeat: USB serial may not be attached yet
    vTaskDelay(pdMS_TO_TICKS(2000));
    String found;
    busLock();
    for (uint8_t addr = 1; addr < 127; addr++) {
      Wire.beginTransmission(addr);
      if (Wire.endTransmission() == 0) found += String(" 0x") + String(addr, HEX);
    }
    busUnlock();
    Serial.printf("[Sprout] I2C on SDA%d/SCL%d:%s (OLED should be 0x3c)\n",
                  SPROUT_OLED_SDA, SPROUT_OLED_SCL, found.c_str());
  }
  busLock();
  // (vcc, addr, reset, periphBegin=false): Wire was already started by the codecs.
  panelOk = panel.begin(SSD1306_SWITCHCAPVCC, 0x3C, true, false);
  if (panelOk) { panel.clearDisplay(); panel.display(); }
  Wire.setTimeOut(50);  // a hiccup must not stall the audio path or shutdown for seconds
  busUnlock();
  Serial.printf("[Sprout] OLED %s\n", panelOk ? "ready" : "not found");
  oled.setFontMode(1);

  while (1) {
    if (shutdownInProgress) {
      vTaskDelete(NULL);  // enterSleep blanks the screen via faceDisplayOff()
      return;
    }
    unsigned long now = millis();
    xSemaphoreTake(stateMutex, portMAX_DELAY);
    bool voice = sproutVoiceActive();
    Face f = now < holdUntil ? holdFace : (voice && serverBase ? baseFace : moodFace);
    xSemaphoreGive(stateMutex);

    DeviceState st = deviceState;
    bool online = WiFi.status() == WL_CONNECTED;
    if (!online) f = FACE_SLEEPY;

    oled.clearBuffer();
    drawEyes(f, now < holdUntil, st == SPEAKING, st == LISTENING && voice, now);
    unsigned long t0 = millis();
    pushChanges();
    unsigned long took = millis() - t0;
    static unsigned long frames = 0, lastBeat = 0, worst = 0;
    frames++;
    if (took > worst) worst = took;
    if (now - lastBeat >= 5000) {
      lastBeat = now;
      Serial.printf("[Sprout] display alive: %lu frames, slowest push %lu ms\n", frames, worst);
      worst = 0;
    }
    static unsigned long lastCheck = 0;
    if (now - lastCheck >= 2000) {
      lastCheck = now;
      busLock();
      if (!busHealthy() && !busHealthy()) busRecover();
      busUnlock();
    }

    vTaskDelay(pdMS_TO_TICKS(40)); // ~15 fps: the I2C push itself takes ~25 ms
  }
}
#endif
