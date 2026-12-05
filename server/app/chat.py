"""One voice chat with the board: Gemini Live (gemini-3.8-live) in and out, Sprout's tools, leaf moves (Gemini's do_move tool).

Board protocol (ElatoAI firmware, unchanged):
  board -> server  binary: mic, 16 kHz PCM16 mono (only while it listens: the board is half duplex)
                   text:   {"type":"sensor"|"event"|"instruction", ...}
  server -> board  binary: speech, Opus (24 kHz)
                   text:   {"type":"auth",...} once, then {"type":"server","msg":...}: RESPONSE.CREATED,
                           RESPONSE.COMPLETE, RESPONSE.ERROR, TRANSCRIPT.USER/AGENT, FACE, ACTION, SESSION.END
Receive loop modelled on elato-pyserver's app/providers/gemini.py.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from contextlib import suppress

from fastapi import WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from . import db, thermal
from .audio import OpusPacketizer, boost
from .sprout import END_SESSION_TOOL, MOVE_TOOL, TOOLS, Sprout, first_message, system_prompt

log = logging.getLogger("sprout.chat")

MODEL = os.getenv("GEMINI_LIVE_MODEL", "gemini-3.8-live").removeprefix("models/")
IS_LIVE_38 = MODEL.startswith("gemini-3.8-live")
VOICE = os.getenv("GEMINI_VOICE", "Sadachbia")
GAIN_DB = float(os.getenv("ESP32_AUDIO_GAIN_DB", "6"))
LEAD_S = 0.8                 # how far ahead of real time we let speech run (the board's buffer is small)
OUT_RATE = 24000             # Gemini speaks 24 kHz PCM16


class Chat:
    def __init__(self, ws: WebSocket, device: dict):
        self.ws, self.device = ws, device
        self.closed = False
        self.opus = OpusPacketizer(OUT_RATE)
        self.session = None
        self.sprout = Sprout(device, self.send_device, self.raise_event)
        # turn state
        self.responding = False
        self.created_sent = False
        self.reply_started = 0.0
        self.reply_sent_s = 0.0
        self.end_after_turn = False
        self.pending_event: str | None = None
        self.last_activity = time.time()
        self.last_user_speech = 0.0
        self.user_text = ""
        self.agent_text = ""
        self.out_lock = asyncio.Lock()
        self.last_board_msg = 0.0  # monotonic time of the last frame from the board (its heartbeat)

    # ---- to the board -------------------------------------------------------------------
    async def send_device(self, msg: str, extra: dict | None = None) -> None:
        if not self.closed:
            with suppress(Exception):
                await self.ws.send_text(json.dumps({"type": "server", "msg": msg, **(extra or {})}))

    async def send_speech(self, pcm: bytes) -> None:
        async with self.out_lock:
            if not self.reply_started:
                self.reply_started = time.monotonic()
            ahead = self.reply_sent_s - (time.monotonic() - self.reply_started)
            if ahead > LEAD_S:
                await asyncio.sleep(ahead - LEAD_S)
            for packet in self.opus.push(boost(pcm, GAIN_DB)):
                await self.ws.send_bytes(packet)
            self.reply_sent_s += len(pcm) / (2 * OUT_RATE)

    async def finish_reply(self) -> None:
        async with self.out_lock:
            for packet in self.opus.flush():
                await self.ws.send_bytes(packet)
        await self.send_device("RESPONSE.COMPLETE")
        if self.sprout.note_ids_spoken and self.reply_sent_s > 1.5:
            # The reply that carried the notes has been sent in full. They count as read only once the board
            # proves it is still there after playing it (see mark_notes).
            ids, self.sprout.note_ids_spoken = self.sprout.note_ids_spoken, []
            still_playing = max(0.0, self.reply_sent_s - (time.monotonic() - self.reply_started))
            asyncio.create_task(self.mark_notes(ids, still_playing))
        self.reply_started, self.reply_sent_s = 0.0, 0.0
        self.created_sent = self.responding = False
        self.last_activity = time.time()
        if self.end_after_turn:
            await self.send_device("SESSION.END")
            await asyncio.sleep(0.5)
            with suppress(Exception):
                await self.ws.close()

    # ---- to Gemini ------------------------------------------------------------------------
    async def send_text(self, text: str) -> None:
        self.responding = True
        await self.session.send_client_content(
            turns=types.Content(role="user", parts=[types.Part(text=text)]), turn_complete=True)

    def raise_event(self, text: str) -> None:
        self.pending_event = text

    async def fire_event(self) -> None:
        if not self.pending_event or self.responding or self.closed or time.time() - self.last_user_speech < 1.2:
            return
        text, self.pending_event = self.pending_event, None
        await self.send_text(text)

    def config(self) -> types.LiveConnectConfig:
        tools = TOOLS + [MOVE_TOOL, END_SESSION_TOOL]
        declarations = [types.FunctionDeclaration(
            name=t["name"], description=t["description"], parameters_json_schema=t["parameters"],
            # 3.8 Live runs tools without pausing the conversation (as in elato-pyserver)
            behavior=types.Behavior.NON_BLOCKING if IS_LIVE_38 else None) for t in tools]
        return types.LiveConnectConfig(
            response_modalities=[types.Modality.AUDIO],
            system_instruction=self.system,
            speech_config=types.SpeechConfig(voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=self.device.get("voice") or VOICE))),
            realtime_input_config=types.RealtimeInputConfig(
                automatic_activity_detection=types.AutomaticActivityDetection(
                    disabled=False, end_of_speech_sensitivity=types.EndSensitivity.END_SENSITIVITY_LOW,
                    silence_duration_ms=500)),
            input_audio_transcription=types.AudioTranscriptionConfig(),
            output_audio_transcription=types.AudioTranscriptionConfig(),
            tools=[types.Tool(function_declarations=declarations)],
        )

    # ---- loops ----------------------------------------------------------------------------------
    async def on_tool_call(self, tool_call) -> None:
        responses = []
        for call in tool_call.function_calls or []:
            args = dict(call.args or {})
            if call.name == "end_session":
                self.end_after_turn = True
                result = json.dumps({"ok": True})
            else:
                result = await self.sprout.run_tool(call.name, args) or json.dumps({"error": f"unknown {call.name}"})
            log.info("tool %s(%s) -> %s", call.name, json.dumps(args), result)
            # Don't make these SILENT: Gemini 3.8 waits for the result before speaking, and a silent one
            # left it mute. The default (WHEN_IDLE) can add a short extra reply, which is harmless.
            responses.append(types.FunctionResponse(id=call.id, name=call.name, response={"result": result}))
        if responses and not self.closed:
            await self.session.send_tool_response(function_responses=responses)
        if self.end_after_turn and not self.responding:
            await self.finish_reply()

    async def receive_loop(self) -> None:
        # session.receive() ends at every turn boundary, so it has to be re-entered (see elato-pyserver).
        while not self.closed:
            async for m in self.session.receive():
                if m.tool_call:
                    asyncio.create_task(self.on_tool_call(m.tool_call))
                sc = m.server_content
                if sc and sc.interrupted:
                    # Cut off mid-reply: any note in it was not heard. Leave it unread and announce it again later.
                    for i in self.sprout.note_ids_spoken:
                        self.sprout.note_ids_seen.discard(i)
                    self.sprout.note_ids_spoken = []
                    self.opus.reset()
                    self.created_sent = False
                    await self.send_device("RESPONSE.COMPLETE")
                if sc and sc.input_transcription and sc.input_transcription.text:
                    self.user_text += sc.input_transcription.text
                    self.last_user_speech = time.time()
                    await self.send_device("TRANSCRIPT.USER", {"text": self.user_text.strip(), "final": False})
                if sc and sc.output_transcription and sc.output_transcription.text:
                    self.agent_text += sc.output_transcription.text
                    await self.send_device("TRANSCRIPT.AGENT", {"text": sc.output_transcription.text, "final": False})
                if m.data:
                    if not self.created_sent:
                        self.created_sent = self.responding = True
                        await self.send_device("RESPONSE.CREATED", {"volume_control": self.device.get("volume", 80)})
                    await self.send_speech(m.data)
                if sc and sc.turn_complete:
                    if sc.interaction_status == types.InteractionStatus.IN_PROGRESS:
                        continue  # extended thinking: still working on this turn
                    asyncio.create_task(self.save_turn(self.user_text, self.agent_text))
                    self.user_text = self.agent_text = ""
                    if self.created_sent or self.end_after_turn:
                        await self.finish_reply()
                    else:
                        self.responding = False

    async def mark_notes(self, ids: list[str], still_playing: float) -> None:
        # The board plays what we sent up to ~1 s behind us. Wait for playback to end, then for a heartbeat
        # (its 1 Hz sensor frame) that arrives after that. No heartbeat = it dropped or crashed mid-note:
        # leave the notes unread so they are read again next time.
        await asyncio.sleep(still_playing + 1.0)
        played_at = time.monotonic()
        for _ in range(60):
            if self.last_board_msg > played_at:
                break
            if self.closed:
                break
            await asyncio.sleep(0.1)
        if self.last_board_msg <= played_at:
            log.warning("board went quiet while %d note(s) were being read: leaving them unread", len(ids))
            for i in ids:
                self.sprout.note_ids_seen.discard(i)
            return
        try:
            await db.mark_notes_delivered(ids)
            log.info("marked %d note(s) as read", len(ids))
        except Exception as e:  # noqa: BLE001
            log.error("could not mark notes read: %s", e)

    async def save_turn(self, user: str, agent: str) -> None:
        with suppress(Exception):
            await db.add_conversation(self.device["id"], "user", user)
            await db.add_conversation(self.device["id"], "assistant", agent)

    async def board_loop(self) -> None:
        while not self.closed:
            msg = await self.ws.receive()
            if msg.get("type") == "websocket.disconnect":
                return
            self.last_board_msg = time.monotonic()
            if msg.get("bytes") is not None:
                pcm = msg["bytes"]
                await self.session.send_realtime_input(audio=types.Blob(data=pcm, mime_type="audio/pcm;rate=16000"))
            elif msg.get("text") is not None:
                with suppress(json.JSONDecodeError):
                    m = json.loads(msg["text"])
                    if m.get("type") == "sensor":
                        if "grid" in m:  # the heat-map keeps flowing during a chat
                            thermal.put(self.device["id"], m["grid"])
                        await self.sprout.on_sensor(m)
                    elif m.get("type") == "event":
                        await self.sprout.on_event(m)
                    elif m.get("type") == "instruction" and m.get("msg") == "END_SESSION":
                        await self.send_device("SESSION.END")
                        return

    async def ticker(self) -> None:
        last_notes = time.time()
        while not self.closed:
            await asyncio.sleep(0.5)
            if time.time() - last_notes > 15 and not self.responding and not self.pending_event:
                last_notes = time.time()  # a note that arrives mid-chat gets read too
                notes = await self.sprout.notes_to_read()
                if notes:
                    self.raise_event(notes)
            await self.fire_event()
            if not self.responding and not self.pending_event:
                self.sprout.tick(time.time() - self.last_activity)

    async def run(self) -> None:
        history = await db.recent_conversations(self.device["id"])
        self.system = system_prompt(self.device, history)
        # google-genai 3.x defaults to an API version without Live (404): pin v1beta.
        client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"),
                              http_options=types.HttpOptions(api_version=os.getenv("GEMINI_API_VERSION", "v1beta")))
        async with client.aio.live.connect(model=MODEL, config=self.config()) as session:
            self.session = session
            log.info("Gemini %s connected", MODEL)
            tasks = [asyncio.create_task(t) for t in (self.board_loop(), self.receive_loop(), self.ticker())]
            # Sprout speaks first, already knowing how the room is (the board sends a sensor frame at once).
            for _ in range(25):  # up to 2.5 s for the board's first sensor frame, so the greeting knows the soil
                if self.sprout.last_sensor_at:
                    break
                await asyncio.sleep(0.1)
            notes = await self.sprout.notes_to_read()
            await self.send_text("Begin this call now, in character. Follow these first-message instructions; do "
                                 "not read them aloud:\n" + first_message(self.device) + self.sprout.greeting_note()
                                 + (f"\nAfter your hello, deliver this:\n{notes}" if notes else ""))
            try:
                done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                for t in done:
                    if t.exception() and not isinstance(t.exception(), WebSocketDisconnect):
                        log.error("chat task failed: %r", t.exception())
            finally:
                self.closed = True
                for t in tasks:
                    t.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
