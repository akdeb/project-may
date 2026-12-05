#ifdef SPROUT
#include "SproutServo.h"
#include "SproutConfig.h"
#include <Arduino.h>
#include <driver/ledc.h>
#include <soc/gpio_periph.h>
#include <soc/io_mux_reg.h>

// Straight on ESP-IDF's LEDC driver (50 Hz, 14-bit), as in the robot build: the Arduino servo
// wrappers misbehaved next to the audio libraries there.
// Timer 0 / channel 0. NOT 7: the RGB LED code (LEDHandler.cpp) uses analogWrite(), which hands out
// channels from the top (7, 6, 5 on timers 3 and 2) and re-configures them on every write.
namespace {
constexpr ledc_timer_t TIMER = LEDC_TIMER_0;
constexpr ledc_channel_t CHANNEL = LEDC_CHANNEL_0;
constexpr int BITS = 14, HZ = 50, US_MIN = 500, US_MAX = 2500;

struct Key { int16_t deg; uint16_t ms; }; // go to deg (offset from rest) over ms
struct Anim { const char *name; const Key *keys; uint8_t n; };

// Offsets from rest (degrees) and how long each step takes (ms). The robot's move set, on one servo.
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
float pos = SERVO_REST_DEG;

void drive(float deg) {
  deg = constrain(deg, SERVO_MIN_DEG, SERVO_MAX_DEG);
  float us = US_MIN + (US_MAX - US_MIN) * deg / 180.0f;
  uint32_t duty = uint32_t(us * ((1 << BITS) - 1) / (1000000.0f / HZ) + 0.5f);
  ledc_set_duty(LEDC_LOW_SPEED_MODE, CHANNEL, duty);
  ledc_update_duty(LEDC_LOW_SPEED_MODE, CHANNEL);
}

[[maybe_unused]] void relax() { // stop pulsing (unused: the servo holds its position, as on the robot)
  ledc_set_duty(LEDC_LOW_SPEED_MODE, CHANNEL, 0);
  ledc_update_duty(LEDC_LOW_SPEED_MODE, CHANNEL);
}

void task(void *) {
  for (;;) {
    int a = pending;
    if (a < 0) { vTaskDelay(pdMS_TO_TICKS(20)); continue; }
    pending = -1;
    Serial.printf("[Sprout] leaves: %s\n", ANIMS[a].name);
    for (int k = 0; k < ANIMS[a].n && pending < 0; k++) {
      float from = pos, to = SERVO_REST_DEG + ANIMS[a].keys[k].deg;
      uint32_t ms = max<uint32_t>(ANIMS[a].keys[k].ms, 20), t0 = millis();
      for (uint32_t t; (t = millis() - t0) < ms && pending < 0;) {
        float x = float(t) / ms;
        float e = x * x * (3 - 2 * x); // ease in/out
        pos = from + (to - from) * e;
        drive(pos);
        vTaskDelay(pdMS_TO_TICKS(10));
      }
      if (pending < 0) { pos = to; drive(pos); }
      if (k == 0) { // is the signal really on the pin, mid-move? (logged, ~20 ms)
        int high = 0;
        for (int i = 0; i < 2000; i++) { high += digitalRead(PIN_SERVO); delayMicroseconds(10); }
        Serial.printf("[Sprout] leaves: %s at %.0f deg, IO%d signal %.1f%% high (5-12%% = PWM present)\n",
                      ANIMS[a].name, pos, PIN_SERVO, 100.0f * high / 2000);
      }
    }
    // Keep holding the position (pulses never stop), like the robot build: no relax() between moves.
  }
}
} // namespace

namespace leaves {

void begin() {
  if (PIN_SERVO < 0) return;
  ledc_timer_config_t tc = {};
  tc.speed_mode = LEDC_LOW_SPEED_MODE;
  tc.duty_resolution = ledc_timer_bit_t(BITS);
  tc.timer_num = TIMER;
  tc.freq_hz = HZ;
  tc.clk_cfg = LEDC_USE_APB_CLK;
  esp_err_t e = ledc_timer_config(&tc);
  ledc_channel_config_t cc = {};
  cc.gpio_num = PIN_SERVO;
  cc.speed_mode = LEDC_LOW_SPEED_MODE;
  cc.channel = CHANNEL;
  cc.timer_sel = TIMER;
  cc.duty = 0;
  if (e == ESP_OK) e = ledc_channel_config(&cc);
  Serial.printf("[Sprout] leaf servo on IO%d: %s\n", PIN_SERVO, esp_err_to_name(e));
  drive(SERVO_REST_DEG);
  // Self-check: read our own pin back while the PWM runs. 90 deg = 1.5 ms of every 20 ms = ~7.5% high.
  PIN_INPUT_ENABLE(GPIO_PIN_MUX_REG[PIN_SERVO]); // read the pin while LEDC drives it
  delay(60);
  int high = 0;
  const int N = 4000;
  for (int i = 0; i < N; i++) { high += digitalRead(PIN_SERVO); delayMicroseconds(10); }
  Serial.printf("[Sprout] servo signal on IO%d: %.1f%% high (want ~7.5%%): %s\n", PIN_SERVO, 100.0f * high / N,
                high > N / 50 && high < N / 5 ? "PWM OK, so if it doesn't move it's the servo's power" : "NO PWM on the pin");
  xTaskCreatePinnedToCore(task, "Sprout Leaves", 3072, nullptr, 2, nullptr, 0);
}

bool play(const char *name) {
  if (PIN_SERVO < 0 || !name) return false;
  for (int i = 0; i < int(sizeof ANIMS / sizeof *ANIMS); i++)
    if (!strcmp(name, ANIMS[i].name)) { pending = i; return true; }
  return false;
}

} // namespace leaves
#endif
