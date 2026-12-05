#pragma once
// Sends readings and events to Supabase (rpc/sprout_ingest), from its own task so a slow
// HTTPS call never stalls audio or the voice socket. Works with or without a voice session.
#include "SproutMood.h"

namespace telemetry {
void begin();                            // starts the upload task
void queueEvent(const SproutEvent &e);   // never blocks; drops if the queue is full
void setLatest(const SproutReading &r);  // the newest reading; uploaded once a minute
} // namespace telemetry
