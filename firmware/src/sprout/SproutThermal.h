#pragma once
#include <stdint.h>
// AMG8833 8x8 thermal camera on its own I2C bus (Wire1, GPIO8/9), as in the robot build.
// Used for presence (a warm body in front of the plant) and to make the eyes follow the person.
namespace thermal {
bool begin();             // false if no sensor answered
struct Frame {
  bool ok = false;
  bool person = false;    // something clearly warmer than the room
  float look = 0;         // -1 (left) .. 1 (right): where the warm blob is
  float hottest_c = 0;    // warmest pixel
  float room_c = 0;       // background estimate (25th percentile)
};
Frame read();             // ~2 ms, call at up to 10 Hz
// The newest 8x8 grid as tenths of a degree C, row by row (for the live heat-map). False if none yet.
bool latestGrid(int16_t out[64]);
} // namespace thermal
