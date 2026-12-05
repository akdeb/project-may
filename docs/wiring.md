# Wiring

The board is an elato-voice-cam v1 (ESP32-S3). It already has the mics, speaker, RGB LED and a button on GPIO6.
Pins are set in `firmware/src/sprout/SproutConfig.h`. Set any pin to `-1` if that part isn't fitted.

| Part | Board pin | Notes |
|---|---|---|
| OLED SSD1306 128x64 (I2C, 0x3C) | SDA 11, SCL 10 | Uses the board's I2C connector, shared with the audio codecs. 3V3. |
| Soil moisture probe (analog out) | GPIO4 | Capacitive v1.2 or a resistive module. 3V3. Calibrate (see firmware/README). |
| DHT22 temp + humidity | GPIO5 | 10k pull-up from data to 3V3 (most breakout boards already have one). DHT11 also works: change `SPROUT_DHT_TYPE`. |
| PIR HC-SR501 | GPIO7 | Powered from 5 V; the output is 3V3-safe. Turn the delay pot fully anticlockwise. |
| Ultrasonic HC-SR04 | TRIG GPIO8, ECHO GPIO9 | **ECHO is 5 V**: use a 1k/2k divider or the 3V3 HC-SR04P. |
| LDR light sensor (optional) | GPIO1 | LDR from 3V3 to GPIO1, 10k from GPIO1 to GND. |
| Leaf servo (stretch goal) | GPIO3 | Not written yet. Power it from 5 V, not 3V3, with a shared ground. |

Don't use these pins: 6 (button), 10-16 (I2C/I2S), 17/18, 38/39/47 (LED), 19/20 (USB).
Only ADC1 pins (GPIO1-10) give analog readings while WiFi is on.
