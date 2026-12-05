# Demo (90 seconds)

**Before going on stage:** run `voice-server` with a working key, check that the family page is open on a phone,
start the soil a bit dry (below 30%), and have a cup of water and an ice pack (or a cold can) ready.

1. **Walk up.** The PIR or ultrasonic sees you, and Sprout greets you by name.
2. **Dry soil.** Sprout says "I'm getting thirsty…". Pour the water: the face changes to love and Sprout says "Ahh, much better!"
   (firmware `watered` event → voice-server reaction).
3. **Cold.** Hold the DHT22 against the ice pack and Sprout says "It's chilly in here, shall I remind you about the heating?"
   (the `cold` event needs `TEMP_HOLD_MS`; drop it to 10 s in `SproutConfig.h` for the demo).
4. **Message.** "Can you tell my grandson I said hi?" Sprout says "Of course!", and the message shows on the family page.
5. **Phone.** Show the family page and tap **Ask Sprout**: "Sprout says: Gran watered me at 9, we chatted twice, and the room's a cosy 20°C."

Record a backup video of the full run once it works.

**Pitch line:** "My gran lives alone 9,000 km away. Sprout gives her something to care for, and gives us a way to
know she's up and about, without a single camera."

**Track:** Care.

**Wording rule (also in the prompts):** say "Sprout hasn't seen her since this morning, so it let you know."
Never say it detects falls, illness or emergencies.
