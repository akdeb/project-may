#pragma once
// Sprout's OLED face (128x64 SSD1306 on the board's I2C bus, address 0x3C).
// Faces: happy thirsty shocked love sleepy annoyed cold hot lonely
// (keep in sync with FACES in voice-server/models/pipeline/tools/sprout.ts)
#include <Arduino.h>
#include <ArduinoJson.h>
#include "SproutSensors.h"

void faceSetup();                           // once, before the task
void faceDisplayTask(void *parameter);      // FreeRTOS task: draws ~12 fps
void faceDisplayOff();
void faceSetReading(const SproutReading &r, const char *mood); // idle panel + mood face
void faceShow(const char *face, uint32_t holdMs);             // e.g. "love" for 5 s after watering
void faceVoiceEnded();                                         // clear captions, back to the mood face
// Voice server messages: TRANSCRIPT.USER, TRANSCRIPT.AGENT, FACE. Returns true if handled.
bool faceHandleServerMessage(const String &msg, JsonDocument &doc);
