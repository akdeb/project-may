-- Local dev seed: one plant with a known key. `supabase db reset` loads it.
-- Put the same key in firmware/src/sprout/secrets.h (SPROUT_DEVICE_KEY).
insert into public.devices (id, device_key, plant_name, owner_name, family_name, timezone)
values ('00000000-0000-0000-0000-000000000001', 'dev-sprout-key', 'Sprout', 'Gran', 'the family', 'Europe/London')
on conflict (id) do nothing;

-- A little history (the last few hours) so the family page has something to show before the hardware works.
insert into public.events (device_id, created_at, kind, detail) values
  ('00000000-0000-0000-0000-000000000001', now() - interval '5 hours 5 minutes', 'visit', '{}'),
  ('00000000-0000-0000-0000-000000000001', now() - interval '5 hours', 'watered', '{"from": 22, "to": 58}'),
  ('00000000-0000-0000-0000-000000000001', now() - interval '4 hours 58 minutes', 'chat', '{}'),
  ('00000000-0000-0000-0000-000000000001', now() - interval '1 hour 30 minutes', 'visit', '{}'),
  ('00000000-0000-0000-0000-000000000001', now() - interval '1 hour 29 minutes', 'chat', '{}'),
  ('00000000-0000-0000-0000-000000000001', now() - interval '1 hour 25 minutes', 'family_message', '{"message": "Gran says hi and asks if you are coming on Sunday."}');

-- One reading every 15 minutes for the last 6 hours: dry before the watering, fine after.
insert into public.readings (device_id, created_at, moisture, temp_c, humidity, distance_cm, presence, light)
select '00000000-0000-0000-0000-000000000001', now() - (m || ' minutes')::interval,
       case when m > 300 then 25 else 55 end, 19.5 + random(), 45 + random() * 5, 200, false, 60
from generate_series(0, 360, 15) as m;

-- Profile for the dev plant. Routine and conversation context only: no health or medical data.
insert into public.profiles (device_id, preferred_name, checkin_cutoff, interests)
values ('00000000-0000-0000-0000-000000000001', 'Lydia', '10:00', '{gardening,her grandchildren}')
on conflict (device_id) do nothing;

-- One family member with a FIXED dev token, so /f/<token> works in development.
-- This repo is public: this token is not a secret. Real family members get the random default.
insert into public.family_members (device_id, name, relationship, access_token)
values ('00000000-0000-0000-0000-000000000001', 'Mosa', 'grandson', 'de7f000000000000000000000000f001')
on conflict (access_token) do nothing;

-- One undelivered note from Mosa, so Sprout has something to read at the first chat.
insert into public.notes (device_id, family_member_id, body)
select '00000000-0000-0000-0000-000000000001', id, 'Mosa says he loves you and he''ll call on Sunday.'
from public.family_members where access_token = 'de7f000000000000000000000000f001';
