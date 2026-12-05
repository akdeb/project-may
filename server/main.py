"""Sprout's server (FastAPI). Run locally:  uv run uvicorn main:app --port 8020   Deploy: Dockerfile (Railway).

    WS  /  and /ws/esp32   the board. Authorization: Bearer <device_key> (devices.device_key in Supabase)
    GET /health            what's loaded (NeuDecide, OpenAI, Gemini model)
"""
from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress

from dotenv import load_dotenv

load_dotenv()  # before the app modules read their env

from fastapi import FastAPI, WebSocket

from app import actions, db
from app.chat import MODEL, Chat

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
log = logging.getLogger("sprout")


@asynccontextmanager
async def lifespan(_: FastAPI):
    # NeuDecide takes a few seconds to load: do it in the background, chats work meanwhile (OpenAI picks moves).
    asyncio.get_running_loop().run_in_executor(None, actions.load_neudecide)
    yield


app = FastAPI(title="Sprout", lifespan=lifespan)


@app.get("/health")
async def health():
    return {"ok": True, "gemini_model": MODEL, **actions.status()}


async def device_socket(ws: WebSocket) -> None:
    auth = ws.headers.get("authorization", "")
    key = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    device = await db.get_device(key) if key else None
    if not device:
        log.warning("rejected a device with key %r", key[:6] + "..." if key else "")
        await ws.close(code=1008)
        return
    await ws.accept()
    log.info("%s's plant connected (rssi %s)", device["owner_name"], ws.headers.get("x-wifi-rssi"))
    await ws.send_json({"type": "auth", "volume_control": device.get("volume", 80), "is_ota": False,
                        "is_reset": False, "pitch_factor": 1})
    asyncio.create_task(_log_chat(device["id"]))
    try:
        await Chat(ws, device).run()
    except Exception as e:  # one chat failing must never take the server down
        log.exception("chat failed: %s", e)
        with suppress(Exception):
            await ws.send_json({"type": "server", "msg": "RESPONSE.ERROR"})
    finally:
        with suppress(Exception):
            await ws.close()
        log.info("chat ended")


async def _log_chat(device_id: str) -> None:
    with suppress(Exception):
        await db.log_event(device_id, "chat")


app.add_api_websocket_route("/", device_socket)
app.add_api_websocket_route("/ws/esp32", device_socket)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8020")))
