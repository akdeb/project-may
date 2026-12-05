-- Profiles and family links.
--
--   profiles        one per plant: who Sprout lives with, her routine and what she likes to talk about
--   family_members  people who can open the family page through a private link: /f/<access_token>
--
-- Same rules as the other tables: RLS on, no policies, so only the service role (web route handlers,
-- voice-server) can read or write them. We also revoke table grants from anon/authenticated as a second lock,
-- because family_members holds the link tokens.

-- Shared trigger: keep updated_at current.
create or replace function public.set_updated_at() returns trigger
language plpgsql
set search_path = public
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

create table public.profiles (
    id              uuid primary key default gen_random_uuid(),
    device_id       uuid not null unique references public.devices(id) on delete cascade,
    preferred_name  text,                                   -- what Sprout calls her, e.g. "Lydia"
    photo_url       text,
    wake_time       time,                                   -- usual time she's up, local to devices.timezone
    checkin_cutoff  time not null default '10:00',          -- local time; no sign of her by then is worth a note to the family
    interests       text[] not null default '{}',           -- conversation topics, e.g. {gardening, her grandchildren}
    notes           text check (char_length(notes) <= 500), -- short, practical, non-medical ("likes the radio on")
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);

comment on table public.profiles is
    'One per device. NO HEALTH OR MEDICAL DATA goes here: no conditions, medication, diagnoses or care needs. '
    'Sprout is a companion, not a monitoring device. Only routine and conversation context.';
comment on column public.profiles.notes is
    'Short, practical and non-medical (max 500 chars). Never health or medical information.';

create trigger profiles_updated_at before update on public.profiles
    for each row execute function public.set_updated_at();

create table public.family_members (
    id            uuid primary key default gen_random_uuid(),
    device_id     uuid not null references public.devices(id) on delete cascade,
    name          text not null,
    relationship  text,                                     -- e.g. grandson, daughter, neighbour
    access_token  text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
    created_at    timestamptz not null default now()
);

comment on column public.family_members.access_token is
    'Secret for the private family link /f/<access_token>. Look it up server side only; never list or expose tokens.';

create index family_members_device on public.family_members (device_id);

alter table public.profiles       enable row level security;
alter table public.family_members enable row level security;

revoke all on table public.profiles, public.family_members from anon, authenticated;
