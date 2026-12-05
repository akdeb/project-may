# Demo (90 seconds)

**Before going on stage:**

- Check `https://sprout-server-production-e797753c.up.railway.app/health` shows `ok`.
- Make sure the board is on a 2.4 GHz network (the serial log shows `[WSc] Connected` during a chat).
- Open the family page on a phone.
- Have an ice pack or a cold can ready.
- For a reliable step 4, drop `TEMP_HOLD_MS` to 10 s in `SproutConfig.h`.

1. **Walk up.** The thermal camera sees you. Sprout's eyes follow you, its leaves wave, and it greets you by name.
2. **Chat.** "How's your day been, Sprout?" Sprout answers out loud and asks about yours. Captions show on the OLED.
3. **Ask for a move.** "Can you do a little dance?" The leaves dance while Sprout answers
   (NeuDecide hears it in about 40 ms; OpenAI is the backup).
4. **Cold.** Hold the DHT22 against the ice pack. The leaves shiver and Sprout says "It's chilly in here, shall I remind you
   about the heating?" (the firmware's `cold` event triggers both).
5. **Message.** "Can you tell my grandson I said hi?" Sprout says "Of course!", and the message shows on the family page.
6. **Phone.** Show the family page: today's visits and chats, the cold alert, the message, and the daily summary.

Record a backup video of the full run once it works.

**Pitch line:** "My gran lives alone 9,000 km away. Sprout gives her something to care for, and gives us a way to
know she's up and about, without a single camera."

**Track:** Care.

**Wording rule (also in the prompts):** say "Sprout hasn't seen her since this morning, so it let you know."
Never say it detects falls, illness or emergencies.
