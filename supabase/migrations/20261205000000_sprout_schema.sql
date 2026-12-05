-- Sprout: a plant that looks after Gran while she looks after it.
--
--   devices        one row per plant (and the voice settings for it)
--   readings       sensor snapshots, about one a minute
--   events         things that happened: watered, visit, chat, cold, family_message...
--   conversations  what was said to and by Sprout
--   summaries      the warm daily message for the family page
--
-- Who writes what:
--   firmware      -> rpc sprout_ingest (anon key + device_key)   readings, events
--   voice-server  -> service role                                 conversations, events (chat, family_message)
--   web           -> service role, server side only               summaries; reads everything
-- RLS is on with no policies, so the anon key can do nothing except call sprout_ingest.

create extension if not exists pgcrypto;

create table public.devices (
    id                   uuid primary key default gen_random_uuid(),
    device_key           text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
    plant_name           text not null default 'Sprout',
    owner_name           text not null default 'Gran',   -- who Sprout lives with
    family_name          text,                            -- who reads the family page
    timezone             text not null default 'Europe/London',
    language             text not null default 'English',
    -- voice (voice-server/main.ts picks the provider)
    provider             text not null default 'deepgram', -- deepgram | pipeline | openai | gemini
    stt_provider         text,                             -- pipeline only: assemblyai | deepgram | mistral | gradium
    llm_provider         text,                             -- pipeline only: assemblyai | deepgram | mistral | custom
    llm_model            text,
    tts_provider         text,                             -- pipeline only
    voice                text,                             -- provider's voice id (null = default)
    volume               int  not null default 80 check (volume between 0 and 100),
    character_prompt     text,                             -- extra personality on top of voice-server's Sprout prompt
    first_message_prompt text,
    last_seen_at         timestamptz,
    created_at           timestamptz not null default now()
);

create table public.readings (
    id          bigint generated always as identity primary key,
    device_id   uuid not null references public.devices(id) on delete cascade,
    created_at  timestamptz not null default now(),
    moisture    real,      -- soil, 0 (dry) .. 100 (soaked)
    temp_c      real,
    humidity    real,
    distance_cm real,      -- ultrasonic: how close the nearest thing is
    presence    boolean,   -- PIR
    light       real       -- 0 (dark) .. 100 (bright), optional LDR
);
create index readings_device_time on public.readings (device_id, created_at desc);

create table public.events (
    id          bigint generated always as identity primary key,
    device_id   uuid not null references public.devices(id) on delete cascade,
    created_at  timestamptz not null default now(),
    -- watered | overwatered | thirsty | visit | chat | cold | hot | quiet | family_message | boot
    kind        text not null,
    detail      jsonb not null default '{}'
);
create index events_device_time on public.events (device_id, created_at desc);

create table public.conversations (
    id          bigint generated always as identity primary key,
    device_id   uuid not null references public.devices(id) on delete cascade,
    created_at  timestamptz not null default now(),
    role        text not null check (role in ('user', 'assistant')),
    content     text not null
);
create index conversations_device_time on public.conversations (device_id, created_at desc);

create table public.summaries (
    id          bigint generated always as identity primary key,
    device_id   uuid not null references public.devices(id) on delete cascade,
    created_at  timestamptz not null default now(),
    day         date not null,
    message     text not null
);
create index summaries_device_day on public.summaries (device_id, day desc, created_at desc);

alter table public.devices       enable row level security;
alter table public.readings      enable row level security;
alter table public.events        enable row level security;
alter table public.conversations enable row level security;
alter table public.summaries     enable row level security;

-- The firmware's only door in. Called as POST /rest/v1/rpc/sprout_ingest with the anon key:
--   { "p_device_key": "...", "p_reading": {"moisture": 41, ...} | null, "p_events": [{"kind": "watered", "detail": {...}}] }
create or replace function public.sprout_ingest(
    p_device_key text,
    p_reading    jsonb default null,
    p_events     jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_device uuid;
    v_event  jsonb;
    v_count  int := 0;
begin
    select id into v_device from devices where device_key = p_device_key;
    if v_device is null then
        raise exception 'unknown device key' using errcode = '28000';
    end if;

    update devices set last_seen_at = now() where id = v_device;

    if p_reading is not null and p_reading <> 'null'::jsonb then
        insert into readings (device_id, moisture, temp_c, humidity, distance_cm, presence, light)
        values (
            v_device,
            (p_reading->>'moisture')::real,
            (p_reading->>'temp_c')::real,
            (p_reading->>'humidity')::real,
            (p_reading->>'distance_cm')::real,
            (p_reading->>'presence')::boolean,
            (p_reading->>'light')::real
        );
    end if;

    for v_event in select * from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) loop
        insert into events (device_id, kind, detail)
        values (v_device, v_event->>'kind', coalesce(v_event->'detail', '{}'::jsonb));
        v_count := v_count + 1;
    end loop;

    return jsonb_build_object('ok', true, 'events', v_count);
end;
$$;

revoke all on function public.sprout_ingest(text, jsonb, jsonb) from public;
grant execute on function public.sprout_ingest(text, jsonb, jsonb) to anon, authenticated, service_role;
