# Data: what's in Supabase and how to read it

For the family page (`web/`). The schema lives in `supabase/migrations/20261205000000_sprout_schema.sql`;
this file explains it. If the two disagree, the migration is right: tell the backend owner.

- **Project:** Supabase cloud `plant-companion`, `https://ozljellkhsvtzgrhopyi.supabase.co` (eu-west-1)
- **Seed device:** id `00000000-0000-0000-0000-000000000001`, device key **`dev-sprout-key`**, owner "Gran",
  timezone `Europe/London`. The seed adds a few hours of history so the page has something to show.

## Keys: who uses which

| Key          | Where                                                             | Can do                                                                                |
| ------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| anon         | the board (`firmware/src/sprout/secrets.h`)                       | Only call `rpc/sprout_ingest`. Reading a table returns `[]`, writing one returns 401. |
| service role | `web` route handlers and `web/lib/` **only**, plus `voice-server` | Everything. Bypasses RLS.                                                             |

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
| `provider`, `stt_provider`, `llm_provider`, `llm_model`, `tts_provider`, `voice`, `volume`, `character_prompt`, `first_message_prompt` |                   | voice settings, used by `voice-server` only                             |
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

### `conversations`: what was said (written by voice-server, used as its memory)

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
| `chat`           | `{}`                                                                  | voice-server | a voice chat started                                           |
| `family_message` | `{"message": "Gran says hi and asks if you are coming on Sunday."}`   | voice-server | Gran asked Sprout to pass a message on                         |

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
    2. `voice-server` env: `SPROUT_DRY_PCT`, `SPROUT_WET_PCT`, `SPROUT_COLD_C`, `SPROUT_HOT_C` (the face and speech during a chat)
    3. `web/components/FamilyPage.tsx`: `30` and `75` hard-coded in the soil tile and the drooping stem
- **Readings arrive once a minute,** but events are sent as they happen. The page polls every 10 s, so a watering shows up
  within about 10 s, while the soil tile can lag by up to a minute.
- **One plant.** `web/lib/day.ts` shows `SPROUT_DEVICE_ID` if set, otherwise the oldest device.
- **Test rows:** events 7–9 (`visit`, `watered`, `cold`) and reading 26, from 14:08 UTC on 5 Dec 2026, came from the ingest test,
  not a real board.
- **The page has no login.** Anyone with the URL can see it (open TODO in `AGENTS.md`).
