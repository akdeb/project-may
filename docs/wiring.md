# Wiring

The board is an elato-voice-cam v1 (ESP32-S3, 8 MB PSRAM). It already has the mics, speaker, RGB LED and a button on GPIO6.
Pins are set in `firmware/src/sprout/SproutConfig.h`.

Headers H1–H6 each give one GPIO plus 3V3 and GND (GPIO3, 4, 5, 7, 8, 9). H8 gives GPIO40/41/42 plus the I/O expander's pins.
**No header has 5 V:** power the servo and the HC-SR04 from a separate 5 V supply, with the grounds joined.

| Part | Board pin | Notes |
|---|---|---|
| Leaf servo | H1: GPIO3 | 5 V from a separate supply. Waves on boot, which shows it works. |
| DHT22 temp + humidity | H2: GPIO4 | 3V3. 10k pull-up DATA→3V3 (often already on the breakout). |
| HC-SR04 ultrasonic | TRIG GPIO5 (H3), ECHO GPIO7 (H4) | 5 V power. **ECHO is 5 V**: ECHO→1k→GPIO7, GPIO7→2k→GND. Or the 3.3 V HC-SR04P. |
| AMG8833 thermal camera | H5/H6: GPIO8 / GPIO9 | Own I2C bus (Wire1), same as the robot build. Either wire order works. 3V3. |
| OLED SSD1306 128x64 | I2C connector: SDA 11 / SCL 10 | Shared with the audio codecs. 3V3. |
| Spare | H8: GPIO40/41/42 | Digital only. |

Not fitted: soil probe, PIR, light sensor (all `-1`). A soil probe needs an analog pin (GPIO1–10, ADC1 only).

Don't use: 6 (button), 10–16 (I2C/I2S), 35–37 (PSRAM), 38/39/47 (LED), 19/20 (USB).
