# supabase/

The team database is Supabase cloud (`ozljellkhsvtzgrhopyi`), which already has these migrations. Local is optional.

Schema: `migrations/20261205000000_sprout_schema.sql`. Seed (one plant, key `dev-sprout-key`, some history): `seed.sql`.

```bash
supabase start          # local stack on :54421; prints the URL, anon key and service role key
supabase db reset       # re-apply migrations + seed
supabase link --project-ref <ref> && supabase db push   # cloud
```

| Table | Written by | Read by |
|---|---|---|
| `devices` | you (SQL / Studio) | server, web |
| `readings` | firmware via `rpc/sprout_ingest` | web |
| `events` | firmware (rpc), server (`chat`, `family_message`) | web, server |
| `conversations` | server | server (memory) |
| `summaries` | web (`/api/summary`) | web |

RLS is on everywhere with no policies. The anon key can only call `sprout_ingest`, which checks the device key.
server and web use the service role key, on the server side only.

New plant: `insert into devices (owner_name, family_name) values ('Nani', 'Akash') returning device_key;`
