#pragma once
// The leaf servo on GPIO3. Moves are short keyframe animations, played by their own task.
// Names (keep in sync with ACTIONS in voice-server/models/pipeline/tools/sprout.ts):
//   wave  perk  droop  dance  nod  shiver  rest
namespace leaves {
void begin();
bool play(const char *name); // false if the name is unknown. Replaces whatever is playing.
} // namespace leaves
