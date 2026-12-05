#ifdef SPROUT
#include "SproutServo.h"
#include "SproutConfig.h"
#include <Arduino.h>
#include <driver/ledc.h>

// Exactly the setup that moved the servos on the bench test (and the robot's motion.cpp): ESP-IDF's LEDC
// driver, one 50 Hz timer (timer 0, 14-bit, APB clock), one channel per servo, signal held on constantly.
// Channels 0/1 on timer 0. Never 5-7 / timers 2-3: the RGB LED's analogWrite() owns those.
namespace {
constexpr int PINS[] = {PIN_SERVO, PIN_SERVO2};
constexpr int DIRS[] = {1, SERVO2_DIR};
constexpr int N = sizeof PINS / sizeof *PINS;
constexpr int BITS = 14, HZ = 50, US_MIN = 500, US_MAX = 2500;

struct Key { int16_t deg; uint16_t ms; }; // go to deg (offset from rest) over ms
struct Anim { const char *name; const Key *keys; uint8_t n; };

// Offsets from rest (degrees) and how long each step takes (ms). The robot's move set.
const Key WAVE[] = {{35, 250}, {-35, 350}, {35, 350}, {-35, 350}, {0, 250}};
const Key CHEER[] = {{60, 300}, {50, 120}, {60, 120}, {50, 120}, {60, 120}, {0, 500}};
const Key DANCE[] = {{30, 200}, {-30, 200}, {30, 200}, {-30, 200}, {50, 250}, {-50, 300}, {30, 200}, {-30, 200}, {0, 250}};
const Key SHRUG[] = {{25, 250}, {25, 400}, {0, 300}};
const Key BOW[] = {{-55, 600}, {-55, 600}, {0, 600}};
const Key PEEKABOO[] = {{-60, 300}, {-60, 900}, {60, 150}, {60, 500}, {0, 400}};
const Key FACEPALM[] = {{-45, 250}, {-45, 900}, {0, 500}};
const Key DRUMROLL[] = {{8, 50}, {-8, 50}, {8, 50}, {-8, 50}, {8, 50}, {-8, 50}, {8, 50}, {-8, 50}, {8, 50}, {-8, 50},
                        {8, 50}, {-8, 50}, {60, 250}, {60, 500}, {0, 400}}; // ...ta-da!
const Key SIXSEVEN[] = {{30, 220}, {-30, 220}, {30, 220}, {-30, 220}, {30, 220}, {-30, 220}, {0, 220}};
const Key NOD[] = {{20, 200}, {0, 200}, {20, 200}, {0, 200}};
const Key SHIVER[] = {{6, 60}, {-6, 60}, {6, 60}, {-6, 60}, {6, 60}, {-6, 60}, {6, 60}, {-6, 60}, {0, 80}};
const Key DROOP[] = {{-45, 1200}, {-45, 1500}, {0, 900}};
const Key PERK[] = {{45, 400}, {38, 150}, {45, 150}, {0, 900}};
const Key REST[] = {{0, 400}};
#define A(n, k) {n, k, uint8_t(sizeof k / sizeof *k)}
const Anim ANIMS[] = {A("wave", WAVE), A("cheer", CHEER), A("dance", DANCE), A("shrug", SHRUG), A("bow", BOW),
                      A("peekaboo", PEEKABOO), A("facepalm", FACEPALM), A("drumroll", DRUMROLL),
                      A("sixseven", SIXSEVEN), A("nod", NOD), A("shiver", SHIVER), A("droop", DROOP),
                      A("perk", PERK), A("stop", REST), A("rest", REST)};

volatile int pending = -1; // index into ANIMS, set by play()
float offset = 0;          // current offset from rest, degrees

// Both servos follow the same offset from rest (DIRS flips one, e.g. for mirrored arms).
void drive(float off) {
  for (int i = 0; i < N; i++) {
    if (PINS[i] < 0) continue;
    // SERVO_GAIN makes every move as big as the bench test that worked (30 <-> 150).
    float deg = constrain(SERVO_REST_DEG + DIRS[i] * off * SERVO_GAIN, SERVO_MIN_DEG, SERVO_MAX_DEG);
    float us = US_MIN + (US_MAX - US_MIN) * deg / 180.0f;
    ledc_set_duty(LEDC_LOW_SPEED_MODE, ledc_channel_t(i), uint32_t(us * ((1 << BITS) - 1) / 20000.0f));
    ledc_update_duty(LEDC_LOW_SPEED_MODE, ledc_channel_t(i));
  }
}

void task(void *) {
  for (;;) {
    int a = pending;
    if (a < 0) {
      // Nothing asked for: keep swinging end to end, like the bench test (SERVO_ALWAYS_SWEEP).
      static uint32_t lastSwing = 0;
      static bool high = false;
      if (SERVO_ALWAYS_SWEEP && millis() - lastSwing >= SERVO_SWEEP_MS) {
        lastSwing = millis();
        high = !high;
        offset = ((high ? SERVO_MAX_DEG : SERVO_MIN_DEG) - SERVO_REST_DEG) / SERVO_GAIN;
        drive(offset);
      }
      vTaskDelay(pdMS_TO_TICKS(20));
      continue;
    }
    pending = -1;
    Serial.printf("[Sprout] leaves: %s\n", ANIMS[a].name);
    // Jump to each pose and hold it, exactly like the bench test that moved the servo (30 <-> 150 jumps).
    // No easing: tiny 10 ms steps are each too small for a servo on 3V3 to start moving.
    for (int k = 0; k < ANIMS[a].n && pending < 0; k++) {
      offset = ANIMS[a].keys[k].deg;
      drive(offset);
      uint32_t ms = max<uint32_t>(ANIMS[a].keys[k].ms, 400), t0 = millis(); // give it time to get there
      while (millis() - t0 < ms && pending < 0) vTaskDelay(pdMS_TO_TICKS(10));
    }
  }
}
} // namespace

namespace leaves {

void begin() {
  ledc_timer_config_t tc = {};
  tc.speed_mode = LEDC_LOW_SPEED_MODE;
  tc.duty_resolution = ledc_timer_bit_t(BITS);
  tc.timer_num = LEDC_TIMER_0;
  tc.freq_hz = HZ;
  tc.clk_cfg = LEDC_USE_APB_CLK;
  esp_err_t e = ledc_timer_config(&tc);
  for (int i = 0; i < N; i++) {
    if (PINS[i] < 0) continue;
    ledc_channel_config_t cc = {};
    cc.gpio_num = PINS[i];
    cc.speed_mode = LEDC_LOW_SPEED_MODE;
    cc.channel = ledc_channel_t(i);
    cc.timer_sel = LEDC_TIMER_0;
    cc.duty = 0;
    esp_err_t c = ledc_channel_config(&cc);
    Serial.printf("[Sprout] servo on IO%d (PWM channel %d): %s\n", PINS[i], i, esp_err_to_name(e ? e : c));
  }
  drive(0); // hold at rest from the start
  xTaskCreatePinnedToCore(task, "Sprout Leaves", 3072, nullptr, 2, nullptr, 0);
}

bool play(const char *name) {
  if (!name) return false;
  for (int i = 0; i < int(sizeof ANIMS / sizeof *ANIMS); i++)
    if (!strcmp(name, ANIMS[i].name)) { pending = i; return true; }
  return false;
}

} // namespace leaves
#endif
