# server/

Sprout's server: FastAPI, deployed on Railway. One WebSocket chat per plant conversation.

- **Voice:** Gemini Live (`gemini-3.8-live`).
- **Leaf moves:** Gemini calls the `do_move` tool itself (the robot's moves: wave, cheer, dance, peekaboo, drumroll...).
- **Data:** Supabase, through its REST API, with the service-role key.

```bash
cp .env.example .env
uv sync && uv run uvicorn main:app --port 8020     # or ./dev.sh from the repo root
curl localhost:8020/health
```

| File | Does |
|---|---|
| `main.py` | App, device auth (`Authorization: Bearer <device_key>`), `/health` |
| `app/chat.py` | One chat: Gemini Live session, audio both ways (paced, Opus), transcripts → OLED captions, tool calls, sensor events |
| `app/sprout.py` | **Sprout's personality**: prompt, tools (`get_plant_status`, `get_todays_activity`, `send_family_message`, `set_face`, `do_move`), the move list, reactions |
| `app/db.py` | Supabase REST: device lookup, conversations, events |
| `app/audio.py` | Opus packetizer + loudness boost (from elato-pyserver) |

Deploy: `railway up --service sprout-server --detach` (see AGENTS.md).
