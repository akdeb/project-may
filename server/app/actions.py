"""Sprout's body: which leaf move (if any) goes with what the person just said.

While Gemini works on its spoken answer, the chat asks this module about the same utterance:
  1. NeuDecide (in this process, ~40 ms on the CPU) listens to the audio itself. It's quick, but it also fires
     moves on plain chat, so its pick only counts if the transcript asks for it (ACTIONS[...]["asks"]).
  2. Otherwise OpenAI reads the transcript and picks a move that fits, or none.
The result goes to the board as {"type":"server","msg":"ACTION","name":"wave"} (SproutServo.cpp).

NeuDecide's weights are gated: accept the terms at https://huggingface.co/neuphonic/neudecide and set HF_TOKEN.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import time

import numpy as np

from .sprout import ACTIONS

log = logging.getLogger("sprout.actions")

USE_NEUDECIDE = os.getenv("NEUDECIDE", "on") != "off"
OPENAI_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_ACTION_MODEL = os.getenv("OPENAI_ACTION_MODEL", "gpt-5.4-mini")

_model = None
_model_error = ""


def load_neudecide() -> None:
    """Blocking (a few seconds). Called once at startup, in a thread."""
    global _model, _model_error
    if not USE_NEUDECIDE:
        return
    t = time.time()
    try:
        from neudecide import NeuDecide
        _model = NeuDecide.from_pretrained(token=os.getenv("HF_TOKEN") or None)
        log.info("NeuDecide loaded in %.1fs", time.time() - t)
    except Exception as e:  # the server still works: OpenAI picks the moves
        _model_error = str(e).splitlines()[0][:300]
        log.warning("NeuDecide not available (%s): OpenAI picks the moves", _model_error)


def status() -> dict:
    return {"neudecide": _model is not None, "neudecide_error": _model_error or None,
            "openai": bool(OPENAI_KEY), "openai_model": OPENAI_ACTION_MODEL}


def enabled() -> bool:
    """True when moves are picked here (so Gemini doesn't get its own move tool and double up)."""
    return USE_NEUDECIDE or bool(OPENAI_KEY)


# NeuDecide's tool format: flat {name, description, parameters}, one tool per move, plus no_action.
_EMPTY = {"type": "object", "properties": {}, "required": []}
NEUDECIDE_TOOLS = [{"name": n, "description": a["description"], "parameters": _EMPTY} for n, a in ACTIONS.items()] + [
    {"name": "no_action", "description": "Just talking or asking a question: nothing to do.", "parameters": _EMPTY}]


def _asks(move: str, transcript: str) -> bool:
    t = f" {transcript.lower()} "
    return any(w in t for w in ACTIONS[move]["asks"])


def _neudecide(pcm16k: bytes) -> str | None:
    audio = np.frombuffer(pcm16k, dtype="<i2").astype(np.float32) / 32768.0
    calls = _model.generate(audio[: 16000 * 10], NEUDECIDE_TOOLS, sample_rate=16000)
    name = calls[0]["name"] if calls else None
    return name if name in ACTIONS else None


_openai = None


async def _openai_pick(transcript: str) -> str | None:
    global _openai
    from openai import AsyncOpenAI
    _openai = _openai or AsyncOpenAI(api_key=OPENAI_KEY)
    res = await _openai.chat.completions.create(
        model=OPENAI_ACTION_MODEL,
        messages=[
            {"role": "system", "content":
                "You control the leaves of Sprout, a talking houseplant, with one small servo. Given what the person "
                "just said to Sprout, call move_leaves if a move clearly fits: they asked for one (wave, dance...), "
                "or a strong feeling calls for it (greeting -> wave, good news -> perk, cold -> shiver, sad news -> "
                "droop, yes -> nod). For ordinary chat, call nothing."},
            {"role": "user", "content": transcript},
        ],
        tools=[{"type": "function", "function": {
            "name": "move_leaves", "description": "Move the leaves.",
            "parameters": {"type": "object", "properties": {"move": {"type": "string", "enum": list(ACTIONS)}},
                           "required": ["move"]}}}],
        tool_choice="auto",
    )
    calls = res.choices[0].message.tool_calls or []
    if not calls:
        return None
    try:
        move = json.loads(calls[0].function.arguments).get("move")
    except (json.JSONDecodeError, AttributeError):
        return None
    return move if move in ACTIONS else None


async def decide(pcm16k: bytes, transcript: str) -> str | None:
    """The move for one utterance, or None. Never raises."""
    t0 = time.perf_counter()
    if _model is not None and len(pcm16k) > 8000:
        try:
            pick = await asyncio.to_thread(_neudecide, pcm16k)
            ms = (time.perf_counter() - t0) * 1000
            if pick and _asks(pick, transcript):
                log.info("NeuDecide -> %s (%.0f ms)", pick, ms)
                return pick
            if pick:
                log.info("NeuDecide said %s, transcript doesn't ask for it: %r", pick, transcript)
        except Exception as e:
            log.error("NeuDecide failed: %s", e)
    if OPENAI_KEY and transcript.strip():
        try:
            pick = await _openai_pick(transcript)
            log.info("OpenAI %s -> %s (%.0f ms)", OPENAI_ACTION_MODEL, pick or "nothing",
                     (time.perf_counter() - t0) * 1000)
            return pick
        except Exception as e:
            log.error("OpenAI failed: %s", e)
    return None
