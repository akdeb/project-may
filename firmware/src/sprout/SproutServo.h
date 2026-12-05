#pragma once
// The leaf servo on GPIO3. Moves are short keyframe animations, played by their own task.
// Names (keep in sync with ACTIONS in server/app/sprout.py):
//   wave cheer dance shrug bow peekaboo facepalm drumroll sixseven nod shiver droop perk stop (rest)
namespace leaves {
void begin();
bool play(const char *name); // false if the name is unknown. Replaces whatever is playing.
} // namespace leaves
