# supabase/

The team database is Supabase cloud (`ozljellkhsvtzgrhopyi`). Local is optional.

Schema: `migrations/` (`20261205000000_sprout_schema.sql`, `20261205150000_profiles_family_members.sql`, `20261205160000_notes.sql`). Add new migrations; never edit an applied one. Seed (one plant, key `dev-sprout-key`, some history): `seed.sql`.

```bash
supabase start          # local stack on :54421; prints the URL, anon key and service role key
supabase db reset       # re-apply migrations + seed
supabase link --project-ref <ref> && supabase db push --remote   # cloud
```

**CLI v3:** `db push` targets the *local* stack unless you pass `--remote`. (`config.toml` uses `[local_smtp]`; v3 rejects the old `[inbucket]`.) `db push` doesn't run `seed.sql` on the cloud. Don't use `--include-seed` there: it would duplicate the history rows.

| Table | Written by | Read by |
|---|---|---|
| `devices` | you (SQL / Studio) | server, web |
| `readings` | firmware via `rpc/sprout_ingest` | web |
| `events` | firmware (rpc), server (`chat`, `family_message`) | web, server |
| `conversations` | server | server (memory) |
| `summaries` | web (`/api/summary`) | web |
| `profiles` | you (SQL / Studio). **No health or medical data** | web, server |
| `family_members` | you (SQL / Studio) | web (`/f/<access_token>`, server side only) |
| `notes` | web ("Send Gran a note"), server (`delivered_at`) | server (read aloud at chat start), web |

RLS is on everywhere with no policies. The anon key can only call `sprout_ingest`, which checks the device key.
server and web use the service role key, on the server side only.

New plant: `insert into devices (owner_name, family_name) values ('Nani', 'Akash') returning device_key;`
