# web/

The family page (Next.js 16, deploy on Vercel). Messages, GoGo mood, Her day and Nudges. Open / for the live plant, /?demo=1 for rehearsal, or a private /f/<token> link for family notes.

```bash
cp .env.example .env.local   # SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (+ ANTHROPIC_API_KEY for the summary)
npm install && npm run dev   # http://localhost:3000
```

| File | Does |
|---|---|
| `components/FamilyPage.tsx` | The page (client component, polls `/api/today` every 10 s) |
| `app/api/today/route.ts` | Today's device, latest reading, events, counts, summary |
| `app/api/summary/route.ts` | POST: writes today's family message and stores it |
| `lib/summary.ts` | Claude interprets the plant readings server-side. The response labels the template fallback |
| `lib/day.ts` | "Today" in the plant's timezone |

This Next.js version is newer than most training data: read `AGENTS.md` here and `node_modules/next/dist/docs/` before changing
routing or caching. `cacheComponents` is on, so route handlers call `await connection()` to stay dynamic.
Vercel: set the root directory to `web/` and add the env vars.
