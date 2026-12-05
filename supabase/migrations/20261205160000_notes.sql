-- Notes: family -> Gran. A family member leaves a short note on the family page; Sprout reads it aloud
-- at the start of her next chat, then marks it delivered.
-- (The other direction, Gran -> family, is the `family_message` event written by the server.)
--
-- Same rules as family_members: RLS on, no policies, table grants revoked from anon/authenticated.
-- Only the service role writes and reads it: web route handlers (insert) and server/ (read + mark delivered).

create table public.notes (
    id                uuid primary key default gen_random_uuid(),
    device_id         uuid not null references public.devices(id) on delete cascade,
    family_member_id  uuid references public.family_members(id) on delete set null, -- null: sender unknown or removed
    body              text not null check (char_length(btrim(body)) between 1 and 280),
    created_at        timestamptz not null default now(),
    delivered_at      timestamptz                                                   -- null until Sprout has read it aloud
);

comment on table public.notes is
    'Family -> Gran notes, read aloud by Sprout at the next chat. delivered_at is set after reading. No health or medical content.';

-- The server's question at every chat start: "undelivered notes for this plant, oldest first".
create index notes_undelivered on public.notes (device_id, created_at) where delivered_at is null;

alter table public.notes enable row level security;

revoke all on table public.notes from anon, authenticated;
