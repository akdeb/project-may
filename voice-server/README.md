# voice-server/

The WebSocket relay between the plant and the speech AI. This is ElatoAI's Deno server, trimmed to four
providers, with Sprout's tools added and auth switched to device keys.

```bash
cp .env.example .env        # Supabase service role key + DEEPGRAM_API_KEY is enough
deno task dev               # ws://0.0.0.0:8000
deno task check             # typecheck
```

The board connects with `Authorization: Bearer <device_key>`. The server looks up that row in `devices`,
and its `provider` column picks the voice stack:

| provider | What | Sprout tools |
|---|---|---|
| `deepgram` (default) | Deepgram Voice Agent: STT + hosted LLM + TTS, one key | yes |
| `pipeline` | Any STT → LLM → TTS mix (`stt_provider`, `llm_provider`, `llm_model`, `tts_provider`) | yes |
| `openai` / `gemini` | Realtime speech-to-speech | not yet (TODO) |

## Files

| File | Does |
|---|---|
| `main.ts` | HTTP upgrade, device auth, picks the provider |
| `supabase.ts` | Sprout's DB adapter: device → the `IUser` shape the providers expect, conversations, events, prompts |
| `models/pipeline/tools/sprout.ts` | **Sprout's brain.** Persona prompt, tools (`get_plant_status`, `get_todays_activity`, `send_family_message`, `set_face`), reactions to sensor events |
| `models/pipeline/runner.ts` | Pipeline turn loop (ElatoAI) |
| `models/realtime/deepgram.ts` | Deepgram Voice Agent bridge (ElatoAI) |

## Messages on the device socket

Device → server (text): `{"type":"sensor",...}` about once a second, `{"type":"event","kind":"watered","detail":{...}}`,
`{"type":"instruction","msg":"INTERRUPT"|"END_SESSION"}`. Binary frames carry the mic audio (16 kHz PCM16).

Server → device (text): `{"type":"auth",...}`, and `{"type":"server","msg":...}` where msg is `RESPONSE.CREATED`,
`RESPONSE.COMPLETE`, `TRANSCRIPT.USER`, `TRANSCRIPT.AGENT`, `FACE`, or `SESSION.END`. Binary frames carry the reply audio (Opus, 24 kHz).

## Deploy

The `Dockerfile` runs on Railway, Fly or anything else that runs containers and sets `PORT`. Then, in the firmware's `secrets.h`,
set `VOICE_HOST` to the hostname, `VOICE_PORT 443` and `VOICE_TLS 1`. Vercel can't host this, because it needs long-lived WebSockets.
