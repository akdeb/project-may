# Data: what's in Supabase and how to read it

For the family page (`web/`). The schema lives in `supabase/migrations/` (`20261205000000_sprout_schema.sql`,
then `20261205150000_profiles_family_members.sql`, then `20261205160000_notes.sql`, then `20261205170000_family_telegram.sql`); this file explains it. If the two disagree, the migration is right: tell the backend owner.

- **Project:** Supabase cloud `plant-companion`, `https://ozljellkhsvtzgrhopyi.supabase.co` (eu-west-1)
- **Seed device:** id `00000000-0000-0000-0000-000000000001`, device key **`dev-sprout-key`**, owner "Gran",
  timezone `Europe/London`, profile name "Lydia", one family member (Mosa, grandson) and one undelivered note from him. The seed adds a few hours of history so the page has something to show.

## Keys: who uses which

| Key          | Where                                                             | Can do                                                                                |
| ------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| anon         | the board (`firmware/src/sprout/secrets.h`)                       | Only call `rpc/sprout_ingest`. Reading a table returns `[]` (`profiles`, `family_members`, `notes`: 401), writing one returns 401. |
| service role | `web` route handlers and `web/lib/` **only**, plus `server` | Everything. Bypasses RLS.                                                             |

The service-role key must never reach the browser. Read it as `process.env.SUPABASE_SERVICE_ROLE_KEY` in server code
(`web/lib/supabase.ts` already does). Never name it `NEXT_PUBLIC_…`, and never import `lib/supabase.ts` from a
`"use client"` component. The page gets its data through `/api/today` instead.

## Tables

RLS is on for every table, with no policies. All times are `timestamptz` (UTC); convert them to the device's `timezone` for display.

### `devices`: one row per plant

| Column                                                                                                                                 | Type              | Notes                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ----------------------------------------------------------------------- |
| `id`                                                                                                                                   | uuid              | primary key                                                             |
| `device_key`                                                                                                                           | text, unique      | the board's secret; generated if not given                              |
| `plant_name`                                                                                                                           | text              | default `Sprout`                                                        |
| `owner_name`                                                                                                                           | text              | who the plant lives with, default `Gran`                                |
| `family_name`                                                                                                                          | text, null        | who reads the family page                                               |
| `timezone`                                                                                                                             | text              | default `Europe/London`; use it for "today" and for showing times       |
| `language`                                                                                                                             | text              | default `English`                                                       |
| `provider`, `stt_provider`, `llm_provider`, `llm_model`, `tts_provider`, `voice`, `volume`, `character_prompt`, `first_message_prompt` |                   | voice settings, used by `server` only                             |
| `last_seen_at`                                                                                                                         | timestamptz, null | updated on every ingest and every voice connection: use it for "online" |
| `created_at`                                                                                                                           | timestamptz       |                                                                         |

```json
{
    "id": "00000000-0000-0000-0000-000000000001",
    "plant_name": "Sprout",
    "owner_name": "Gran",
    "family_name": "the family",
    "timezone": "Europe/London",
    "last_seen_at": "2026-12-05T14:08:15Z"
}
```

### `readings`: sensor snapshot, about one a minute

| Column        | Type          | Notes                                                     |
| ------------- | ------------- | --------------------------------------------------------- |
| `id`          | bigint        |                                                           |
| `device_id`   | uuid          | → `devices.id`                                            |
| `created_at`  | timestamptz   |                                                           |
| `moisture`    | real, null    | soil 0 (dry) – 100 (soaked)                               |
| `temp_c`      | real, null    | room °C                                                   |
| `humidity`    | real, null    | %                                                         |
| `distance_cm` | real, null    | ultrasonic distance to the nearest thing; null if no echo |
| `presence`    | boolean, null | someone near: **PIR or ultrasonic < 120 cm** (see quirks) |
| `light`       | real, null    | 0 (dark) – 100 (bright); null if no light sensor          |

Any sensor that isn't fitted or failed to read comes through as `null`. Always handle null.

```json
{
    "created_at": "2026-12-05T14:08:15Z",
    "moisture": 22,
    "temp_c": 19.5,
    "humidity": 45,
    "distance_cm": null,
    "presence": false,
    "light": 60
}
```

### `events`: things that happened (the timeline)

| Column       | Type        | Notes                                     |
| ------------ | ----------- | ----------------------------------------- |
| `id`         | bigint      | increasing; handy as a "new event" marker |
| `device_id`  | uuid        |                                           |
| `created_at` | timestamptz |                                           |
| `kind`       | text        | see the table below                       |
| `detail`     | jsonb       | shape depends on `kind`; `{}` if none     |

```json
{ "id": 8, "created_at": "2026-12-05T14:08:15Z", "kind": "watered", "detail": { "from": 22, "to": 58 } }
```

### `conversations`: what was said (written by server, used as its memory)

`id`, `device_id`, `created_at`, `role` (`user` | `assistant`), `content` (text). The family page doesn't need it.

### `summaries`: the daily "Sprout says…" message

`id`, `device_id`, `created_at`, `day` (date, in the plant's timezone), `message` (text). Written by `POST /api/summary`;
there can be several per day, so show the newest.

```json
{
    "day": "2026-12-05",
    "message": "Sprout says: Gran watered me at 14:08, we chatted twice, and the room's 20°C.",
    "created_at": "2026-12-05T16:30:00Z"
}
```

### `profiles`: who Sprout lives with (one per device)

**No health or medical data goes here:** no conditions, medication, diagnoses or care needs. Only routine and
conversation context. The table comment in the migration says so too.

| Column           | Type         | Notes                                                                                  |
| ---------------- | ------------ | -------------------------------------------------------------------------------------- |
| `id`             | uuid         |                                                                                        |
| `device_id`      | uuid, unique | → `devices.id`; one profile per plant                                                  |
| `preferred_name` | text, null   | what Sprout and the page call her, e.g. "Lydia" (`devices.owner_name` is the fallback) |
| `photo_url`      | text, null   |                                                                                        |
| `wake_time`      | time, null   | her usual time up, **local** to `devices.timezone`                                     |
| `checkin_cutoff` | time         | default `10:00`, local. If nothing's been noticed by then, the page can say so         |
| `interests`      | text[]       | conversation topics; `{}` if none                                                      |
| `notes`          | text, null   | short (max 500 chars), practical, non-medical: "likes the radio on"                    |
| `created_at`     | timestamptz  |                                                                                        |
| `updated_at`     | timestamptz  | set automatically on every update                                                      |

```json
{
    "device_id": "00000000-0000-0000-0000-000000000001",
    "preferred_name": "Lydia",
    "photo_url": null,
    "wake_time": null,
    "checkin_cutoff": "10:00:00",
    "interests": ["gardening", "her grandchildren"],
    "notes": null
}
```

A device may have no profile yet (`maybeSingle()` returns `null`), so fall back to `devices.owner_name`.
`checkin_cutoff` is wording for the page ("hasn't been seen yet this morning"), never an alarm. See the ground rules in `AGENTS.md`.

### `family_members`: who can open the family page

| Column         | Type         | Notes                                                       |
| -------------- | ------------ | ----------------------------------------------------------- |
| `id`           | uuid         |                                                             |
| `device_id`    | uuid         | → `devices.id`; a plant can have several family members     |
| `name`         | text         | e.g. "Mosa"                                                 |
| `relationship` | text, null   | e.g. "grandson"                                             |
| `access_token` | text, unique | 32 hex chars, random by default. The secret in `/f/<token>` |
| `telegram_chat_id` | bigint, unique, null | their Telegram chat, set by `/start <access_token>` in the bot ([Telegram](#telegram)) |
| `created_at`   | timestamptz  |                                                             |

See [Family links](#family-links) below.

### `notes`: family → Gran, read aloud by Sprout

| Column             | Type              | Notes                                                                      |
| ------------------ | ----------------- | -------------------------------------------------------------------------- |
| `id`               | uuid              |                                                                            |
| `device_id`        | uuid              | → `devices.id`: whose plant reads it                                       |
| `family_member_id` | uuid, null        | → `family_members.id`, who sent it; `null` if unknown or since removed     |
| `body`             | text              | 1–280 chars after trimming (blank or longer is rejected with a 400)       |
| `created_at`       | timestamptz       |                                                                            |
| `delivered_at`     | timestamptz, null | `null` until Sprout has read it aloud; the server sets it after reading    |

```json
{ "body": "Mosa says he loves you and he'll call on Sunday.", "family_members": { "name": "Mosa", "relationship": "grandson" }, "delivered_at": null }
```

This is the **family → Gran** direction. **Gran → family** is the `family_message` event (below). See [Notes](#notes-family--gran) for both flows.

## Event kinds

| `kind`           | `detail`                                                              | Written by   | When                                                           |
| ---------------- | --------------------------------------------------------------------- | ------------ | -------------------------------------------------------------- |
| `watered`        | `{"from": 22, "to": 58}` (ints, soil %)                               | firmware     | soil rose ≥ 8 points within 15 s; at most once per 2 min       |
| `overwatered`    | `{}`                                                                  | firmware     | soil went above 75 %                                           |
| `thirsty`        | `{"moisture": 24}` (int)                                              | firmware     | soil below 30 % for over a minute                              |
| `visit`          | `{"distance_cm": 85, "pir": true}` (`distance_cm` is `-1` if no echo) | firmware     | someone arrived after ≥ 1 min with nobody there                |
| `cold`           | `{"temp_c": 14.8}` (1 decimal)                                        | firmware     | below 16 °C for `TEMP_HOLD_MS` (2 min, or 10 s in demo builds) |
| `hot`            | `{"temp_c": 28.6}`                                                    | firmware     | above 28 °C for `TEMP_HOLD_MS`                                 |
| `quiet`          | `{"hours": 4}` (int)                                                  | firmware     | nobody seen for 4 h in daylight                                |
| `boot`           | `{}`                                                                  | firmware     | board powered on                                               |
| `chat`           | `{}`                                                                  | server | a voice chat started                                           |
| `family_message` | `{"message": "Gran says hi and asks if you are coming on Sunday."}`   | server | Gran asked Sprout to pass a message on                         |

Seed rows for `visit` have `detail: {}`, so treat every `detail` field as optional.
To add a new kind, follow "Contracts" in `AGENTS.md`: firmware, family page and voice server change together.

## Example queries (server side only)

Both use the service-role client from `web/lib/supabase.ts`, inside a route handler or `lib/` code.
`web/lib/day.ts` already does this; these are the patterns to copy.

**Today's events, newest first** (today = since midnight in the plant's timezone):

```ts
import { db } from "@/lib/supabase";
import { startOfDay } from "@/lib/day";

const { iso } = startOfDay(device.timezone); // midnight local, as a UTC ISO string
const { data: events, error } = await db()
    .from("events")
    .select("id, created_at, kind, detail")
    .eq("device_id", device.id)
    .gte("created_at", iso)
    .order("created_at", { ascending: false });
```

**Latest reading:**

```ts
const { data: latest } = await db()
    .from("readings")
    .select("created_at, moisture, temp_c, humidity, distance_cm, presence, light")
    .eq("device_id", device.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle(); // null before the first reading
```

The same in SQL, for the Supabase SQL editor:

```sql
select id, created_at, kind, detail from events
where device_id = '00000000-0000-0000-0000-000000000001'
  and created_at >= (date_trunc('day', now() at time zone 'Europe/London') at time zone 'Europe/London')
order by created_at desc;

select * from readings
where device_id = '00000000-0000-0000-0000-000000000001'
order by created_at desc limit 1;
```

**Get the profile for a device:**

```ts
const { data: profile } = await db()
    .from("profiles")
    .select("preferred_name, photo_url, wake_time, checkin_cutoff, interests, notes")
    .eq("device_id", device.id)
    .maybeSingle(); // null if no profile yet: fall back to device.owner_name
```

**Find the device by a family access token** (one round trip, with the device and profile embedded):

```ts
const { data: member } = await db()
    .from("family_members")
    .select(
        "id, name, relationship, device:devices(id, plant_name, owner_name, timezone, profile:profiles(preferred_name, photo_url, checkin_cutoff))",
    )
    .eq("access_token", token)
    .maybeSingle(); // null = unknown token -> 404
// member.device.profile is an object (or null): profiles.device_id is unique, so it embeds one-to-one.
```

```sql
select p.* from profiles p where p.device_id = '00000000-0000-0000-0000-000000000001';

select f.name, f.relationship, d.id as device_id, d.plant_name, d.timezone
from family_members f join devices d on d.id = f.device_id
where f.access_token = 'de7f000000000000000000000000f001';
```

## Family links

Each family member gets a private link: **`/f/<access_token>`** opens that family's page. There's no login, so the token is the only lock. Handle it like a password:

- **Look it up server side** with the service-role client (a route handler or `lib/`, like `/api/today`). The anon key
  can't read `profiles` or `family_members` at all: it gets `401 permission denied`, not `[]`.
- **Unknown token → 404.** Use `notFound()`, the same response for a malformed or a missing token, with no hint about which.
  Optionally reject anything that isn't `/^[0-9a-f]{32}$/` before querying.
- **Never expose the token list.** No API that lists family members or tokens, and never send `access_token` to the browser
  beyond the one already in the URL. Select only the columns the page needs.
- Scope everything on the page to `member.device.id`, never to a device id taken from the request.
- **Dev link:** `/f/de7f000000000000000000000000f001` → Mosa (grandson) → the seed plant (Lydia). It's in `seed.sql`
  and in the cloud. **This repo is public, so that token isn't secret.** Delete it or rotate it before a real family uses the page.
- **New family member:** `insert into family_members (device_id, name, relationship) values ('<device id>', 'Akash', 'grandson') returning access_token;`
- **Revoke a link:** delete the row, or `update family_members set access_token = encode(extensions.gen_random_bytes(16), 'hex') where id = '…';`

## Notes: family → Gran

A family member types a note on their page, and Sprout reads it to Gran at the start of her next chat. Both sides use the
service-role key, server side only. The anon key gets `401` on `notes`.

### 1. Web: "Send Gran a note" (route handler or server action)

Resolve the sender from the token in the URL (see [Family links](#family-links)). Never take `device_id` or
`family_member_id` from the request body.

```ts
import { notFound } from "next/navigation";
import { db } from "@/lib/supabase";

const { data: member } = await db()
    .from("family_members")
    .select("id, device_id")
    .eq("access_token", token)
    .maybeSingle();
if (!member) notFound();

const body = String(formData.get("body") ?? "").trim();
if (body.length < 1 || body.length > 280) return { error: "Notes are 1–280 characters." }; // the database enforces this too

const { data: note, error } = await db()
    .from("notes")
    .insert({ device_id: member.device_id, family_member_id: member.id, body })
    .select("id, created_at")
    .single();
```

To show "waiting for Gran" vs "Sprout read it to her", list this family member's own notes:

```ts
const { data: sent } = await db()
    .from("notes")
    .select("id, body, created_at, delivered_at")
    .eq("family_member_id", member.id)
    .order("created_at", { ascending: false })
    .limit(10);
```

### 2. Server: read notes at the start of a chat (`server/app/db.py`, httpx like the rest)

```python
async def undelivered_notes(device_id: str) -> list[dict]:
    """Notes Sprout hasn't read yet, oldest first, with the sender's name."""
    r = await client().get("/notes", params={
        "select": "id,body,created_at,family_members(name,relationship)",
        "device_id": f"eq.{device_id}", "delivered_at": "is.null", "order": "created_at"})
    return r.json() if r.is_success else []


async def mark_notes_delivered(note_ids: list[str]) -> None:
    """Call after Sprout has read them aloud. `delivered_at=is.null` keeps the first delivery time."""
    if not note_ids:
        return
    r = await client().patch("/notes",
        params={"id": f"in.({','.join(note_ids)})", "delivered_at": "is.null"},
        json={"delivered_at": datetime.now(ZoneInfo("UTC")).isoformat()})
    r.raise_for_status()
```

The order:

1. On connect, after `get_device()`: `notes = await undelivered_notes(device["id"])`.
2. If there are any, tell Gemini in the session instructions to pass them on first, in Sprout's voice, e.g.
   `Before anything else, pass on these notes from her family: Mosa (grandson): "Mosa says he loves you and he'll call on Sunday."`
   If `family_members` is `null`, say "your family".
3. **Mark them delivered only once Sprout has actually said them:** after the first `RESPONSE.COMPLETE` of that session.
   If the chat drops before then, they stay undelivered and come up at the next chat.

The same in SQL:

```sql
select n.id, n.body, f.name from notes n left join family_members f on f.id = n.family_member_id
where n.device_id = '00000000-0000-0000-0000-000000000001' and n.delivered_at is null
order by n.created_at;

update notes set delivered_at = now() where id in ('…') and delivered_at is null;
```

Reset the demo note so Sprout reads it again: `update notes set delivered_at = null where body like 'Mosa says%';`

## Telegram

Family can also message Gran from Telegram. Their texts land in `notes`, so the server reads them aloud exactly like notes from the page.

- **Function:** `supabase/functions/telegram-webhook/` (Edge Function), `https://ozljellkhsvtzgrhopyi.supabase.co/functions/v1/telegram-webhook`.
  Deployed with `--no-verify-jwt` (also pinned in `config.toml`): Telegram can't send a JWT. Instead, every request must carry
  `X-Telegram-Bot-Api-Secret-Token`, or it gets a 401.
- **Linking:** in the bot, send `/start <access_token>` (the same 32-hex code as the family link). That sets
  `family_members.telegram_chat_id`. One chat links to one family member; linking with another code moves it. Deep link:
  `https://t.me/<bot username>?start=<access_token>` does the same in one tap.
- **Messages:** any text from a linked private chat becomes a note (`device_id` and `family_member_id` from the linked member, trimmed to 280 characters).
  The bot replies "Sprout will read this to <name> at the next chat 🌱". Unlinked chats are told to send `/start <your family code>`.
  Groups, edits, commands and non-text messages never become notes.
- **Secrets** (`supabase secrets set`, never in git): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`.
  `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to the function automatically.
- **Redeploy:** `supabase functions deploy telegram-webhook --no-verify-jwt`.
- **Register the webhook again** after rotating either secret (keep the token out of your shell history):
  `curl -sS "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" -d url=https://ozljellkhsvtzgrhopyi.supabase.co/functions/v1/telegram-webhook -d secret_token=$TELEGRAM_WEBHOOK_SECRET -d 'allowed_updates=["message"]'`.
  Check it with `getWebhookInfo`.
- **Unlink someone:** `update family_members set telegram_chat_id = null where name = 'Mosa';`
- **Logs:** Supabase dashboard → Edge Functions → telegram-webhook → Logs. Errors are logged, and Telegram still gets a 200 so it doesn't retry and duplicate a note.

## Faking the plant

No board yet? Send what the board sends, with the **anon** key:

```bash
curl -X POST "https://ozljellkhsvtzgrhopyi.supabase.co/rest/v1/rpc/sprout_ingest" \
  -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" \
  -d '{"p_device_key":"dev-sprout-key","p_reading":{"moisture":60,"temp_c":19.5},"p_events":[{"kind":"watered","detail":{"from":22,"to":58}}]}'
# -> {"ok": true, "events": 1}
```

`p_reading` can be `null` (events only) and `p_events` can be `[]` (reading only). An unknown device key returns 403.

## Known quirks

- **`presence` is not just the PIR.** The firmware sets it to _PIR **or** ultrasonic < 120 cm_ (`NEAR_CM`). The schema
  comment says "PIR"; the firmware is what counts.
- **Thresholds live in three places** and must be changed together:
    1. `firmware/src/sprout/SproutConfig.h`: `DRY_PCT 30`, `WET_PCT 75`, `COLD_C 16`, `HOT_C 28` (these decide the events)
    2. `server` env: `SPROUT_DRY_PCT`, `SPROUT_WET_PCT`, `SPROUT_COLD_C`, `SPROUT_HOT_C` (the face and speech during a chat)
    3. `web/components/FamilyPage.tsx`: `30` and `75` hard-coded in the soil tile and the drooping stem
- **Readings arrive once a minute,** but events are sent as they happen. The page polls every 10 s, so a watering shows up
  within about 10 s, while the soil tile can lag by up to a minute.
- **One plant.** `web/lib/day.ts` shows `SPROUT_DEVICE_ID` if set, otherwise the oldest device.
- **Test rows:** events 7–9 (`visit`, `watered`, `cold`) and reading 26, from 14:08 UTC on 5 Dec 2026, came from the ingest test,
  not a real board.
- **The page has no login.** Anyone with the URL can see it (open TODO in `AGENTS.md`).
