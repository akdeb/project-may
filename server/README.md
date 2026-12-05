# server/

Sprout's server: FastAPI, deployed on Railway. One WebSocket chat per plant conversation.

- **Voice:** Gemini Live (`gemini-3.8-live`).
- **Leaf moves:** NeuDecide, running in-process, with OpenAI (`gpt-5.4-mini`) as backup.
- **Data:** Supabase, through its REST API, with the service-role key.

```bash
cp .env.example .env
uv sync && uv run uvicorn main:app --port 8020     # or ./dev.sh from the repo root
curl localhost:8020/health
```

| File | Does |
|---|---|
| `main.py` | App, device auth (`Authorization: Bearer <device_key>`), `/health`, loads NeuDecide at startup |
| `app/chat.py` | One chat: Gemini Live session, audio both ways (paced, Opus), transcripts → OLED captions, tool calls, sensor events |
| `app/sprout.py` | **Sprout's personality**: prompt, tools (`get_plant_status`, `get_todays_activity`, `send_family_message`, `set_face`), leaf moves, reactions |
| `app/actions.py` | Utterance → leaf move: NeuDecide (checked against the transcript), then OpenAI |
| `app/db.py` | Supabase REST: device lookup, conversations, events |
| `app/audio.py` | Opus packetizer + loudness boost (from elato-pyserver) |

Deploy: `railway up --service sprout-server --detach` (see AGENTS.md). NeuDecide's weights are gated, so `HF_TOKEN` must
belong to an account that accepted the terms at huggingface.co/neuphonic/neudecide.
