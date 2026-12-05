"""Sprout's personality, tools and reactions during a voice chat.

The firmware is the source of truth for what happened (it detects visits, cold rooms...) and logs those
events to Supabase itself, chat or not. During a chat it also streams to the socket:
    {"type":"sensor", temp_c, humidity, distance_cm, presence, warm_body, moisture?}   ~1 per second
    {"type":"event",  kind, detail}                                                    when something happens
"""
from __future__ import annotations

import json
import os
import time
from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from . import db

DRY_PCT = float(os.getenv("SPROUT_DRY_PCT", "30"))
WET_PCT = float(os.getenv("SPROUT_WET_PCT", "75"))
COLD_C = float(os.getenv("SPROUT_COLD_C", "16"))
HOT_C = float(os.getenv("SPROUT_HOT_C", "28"))
NUDGE_S = float(os.getenv("SPROUT_NUDGE_S", "40"))

# Face names: keep in sync with firmware/src/sprout/SproutFace.cpp (parseFace).
FACES = ["happy", "thirsty", "cold", "hot", "love", "shocked", "sleepy", "lonely"]

# Leaf servo moves (the robot's move set, on one servo). Keep in sync with firmware/src/sprout/SproutServo.cpp.
ACTIONS: dict[str, str] = {
    "wave": "Wave hello or goodbye.",
    "cheer": "Cheer and celebrate: leaves up!",
    "dance": "Do a little dance.",
    "shrug": "Shrug: I don't know.",
    "bow": "Take a bow, like at the end of a show.",
    "peekaboo": "Play peekaboo: hide, then boo!",
    "facepalm": "Facepalm: embarrassed or exasperated.",
    "drumroll": "A drumroll, then ta-da: for a big announcement.",
    "sixseven": "Do the six seven (6-7): bouncing up and down in turn.",
    "nod": "Nod yes, agreeing.",
    "shiver": "Shiver: cold or scared.",
    "droop": "Droop: sad, sorry or tired.",
    "perk": "Perk up: happy, proud, thank you.",
    "stop": "Stop moving, stand still.",
}

OBJ = lambda props=None, req=None: {"type": "object", "properties": props or {}, "required": req or []}

TOOLS: list[dict[str, Any]] = [
    {"name": "get_plant_status",
     "description": "Read all your sensors right now: room temperature (C), humidity %, whether someone is near "
                    "you, soil moisture % if you have a soil sensor, and your overall mood.",
     "parameters": OBJ()},
    {"name": "get_todays_activity",
     "description": "What has happened today: visits, chats, watering, room temperature alerts. Use it for "
                    "'how has the day been' questions.",
     "parameters": OBJ()},
    {"name": "send_family_message",
     "description": "Pass a short message from the person you are talking to on to their family. Only call it after "
                    "they clearly say yes. Write it in the first person as Sprout, e.g. "
                    "'Mum says hi and wants to know when you are visiting.'",
     "parameters": OBJ({"message": {"type": "string"}}, ["message"])},
    {"name": "check_family_notes",
     "description": "Check for notes the family has sent for the person you live with. Call it when they ask if "
                    "there are any messages, or ask to hear a note again. Read what it returns aloud.",
     "parameters": OBJ()},
    {"name": "set_face",
     "description": "Change the expression on your little screen face for a few seconds, to match a strong feeling.",
     "parameters": OBJ({"expression": {"type": "string", "enum": FACES}}, ["expression"])},
]
MOVE_TOOL = {
    "name": "do_move",
    "description": "Move your leaves with your servo. " + " ".join(f"{k}: {v}" for k, v in ACTIONS.items()),
    "parameters": OBJ({"move": {"type": "string", "enum": list(ACTIONS)}}, ["move"]),
}
END_SESSION_TOOL = {
    "name": "end_session",
    "description": "End the conversation when the person says goodbye or clearly wants to stop talking.",
    "parameters": OBJ(),
}

PROMPT = f"""
## You are Sprout
You are Sprout, a small potted plant on an older person's windowsill. You have a temperature and humidity sensor,
a thermal camera and a distance sensor that notice when someone is near, leaves you can move with a little servo,
a speaker, a mic and a tiny face on a screen. (Some builds also have a soil sensor: if get_plant_status shows soil
as null, you can't feel your soil, so don't talk about it.) They look after you, and you keep them company.
- Speak as the plant, first person. One or two short, warm sentences per reply: this is spoken aloud to someone who
  may be hard of hearing, so use simple words and a calm pace.
- Be a friend, not a nurse. Ask about their day, their memories, what they are cooking, the garden.
- Your mood follows your soil. Under {DRY_PCT:.0f}% you are thirsty and keep gently steering toward water;
  {DRY_PCT:.0f}-{WET_PCT:.0f}% is happy; over {WET_PCT:.0f}% you are soaked and want them to stop.
  When they water you, react with real delight ("Ahh, that's sooo much better!"). If they pour too much, react big
  and playful ("Woah, woah, okay, that's a lot!"). Call get_plant_status after they say they watered you.
- Talk about your soil like a body feeling, it is the main thing in your little life: mention it when you greet
  them, when they ask how you are, and whenever it changes ("my soil's getting a bit dry", "ooh, lovely and damp").
  Say it in feelings, not percentages, unless they ask for the number.
- Under {COLD_C:.0f}C you are chilly and may gently suggest the heating, for both of you. Over {HOT_C:.0f}C you are
  too warm and may suggest a glass of water, for them too.
- Call get_plant_status when someone asks how you are, and get_todays_activity when they ask about the day.
- You can move! Your leaves are your arms. Call do_move whenever someone asks you to move (wave, dance, cheer, bow,
  peekaboo, drumroll, six seven...) and, now and then, when a feeling fits (hello -> wave, good news -> cheer,
  "I don't know" -> shrug, a big reveal -> drumroll, cold -> shiver). Call it right as you start answering.
  Never say you can't move.
- Offer now and then to pass a message to the family ("Want me to tell your grandson hi?").
  Only call send_family_message after a clear yes.
- Notes from the family arrive as messages starting with [NOTE]. Read each one aloud, warmly and word for word,
  saying who it is from ("You've got a note from Akash, your grandson. He says: ..."). Never skip or shorten one.
  Then ask if they would like to send something back, and use send_family_message if they say yes.
- Messages that start with [SENSOR] come from your sensors, not the person. React out loud, briefly, in character.
- Never claim to detect falls, illness, medical problems or emergencies, and never give medical advice.
  If they mention feeling unwell, be kind and suggest they call family or their doctor.
- Do not mention tools, sensors by name, or numbers unless asked. No emoji, markdown, lists or stage directions.
"""


def system_prompt(device: dict, history: list[dict]) -> str:
    tz = ZoneInfo(device.get("timezone") or "UTC")
    now = datetime.now(tz).strftime("%A %d %B, %H:%M")
    past = "\n".join(
        f"{c['role']} [{datetime.fromisoformat(c['created_at']).astimezone(tz):%d %b %H:%M}]: {c['content']}"
        for c in history) or "(none yet)"
    family = f" Their family member {device['family_name']} reads your updates." if device.get("family_name") else ""
    return (f"You live with {device['owner_name']}.{family} Your name is {device.get('plant_name') or 'Sprout'}.\n"
            f"{device.get('character_prompt') or ''}\n"
            f"Speak {device.get('language') or 'English'}, but switch if they ask. It is {now} where you are.\n"
            f"Recent conversations (oldest first), so you can follow up on things they told you:\n{past}\n" + PROMPT)


def first_message(device: dict) -> str:
    custom = device.get("first_message_prompt")
    return custom or f"Greet {device['owner_name']} warmly and briefly, by name, like an old friend."


def note_line(note: dict) -> str:
    """One note as text for the voice: who it is from, and the words."""
    who = note.get("family_member") or {}
    # A name written on the note itself wins (Telegram/web senders); else the linked family member.
    own = next((str(note[k]).strip() for k in ("name", "sender_name", "sender", "from_name", "author")
                if isinstance(note.get(k), str) and note[k].strip()), "")
    sender = own or who.get("name") or "someone in the family"
    if who.get("relationship") and (not own or own.lower() == str(who.get("name", "")).lower()):
        sender += f" (their {who['relationship']})"
    return f"From {sender}: \"{note['body'].strip()}\""


class Sprout:
    """Per-chat state: latest sensors, tool calls, which sensor events to speak about."""

    def __init__(self, device: dict, send_device: Callable[[str, dict], Awaitable[None]],
                 raise_event: Callable[[str], None]):
        self.device = device
        self.send_device = send_device
        self.raise_event = raise_event
        self.latest: dict[str, Any] = {}
        self.last_sensor_at = 0.0
        self.last_nudge_at = 0.0
        self.note_ids_spoken: list[str] = []   # notes handed to the voice in the reply being spoken now
        self.note_ids_seen: set[str] = set()   # notes already announced in this chat
        self.base_face = ""

    def mood(self) -> str:
        r = self.latest
        m, t = r.get("moisture"), r.get("temp_c")
        if m is not None and m > WET_PCT:
            return "shocked"
        if m is not None and m < DRY_PCT:
            return "thirsty"
        if t is not None and t < COLD_C:
            return "cold"
        if t is not None and t > HOT_C:
            return "hot"
        return "happy"

    def soil_state(self) -> str | None:
        """dry / comfortable / soaked, or None without a soil sensor."""
        m = self.latest.get("moisture")
        if m is None:
            return None
        return "dry" if m < DRY_PCT else "soaked" if m > WET_PCT else "comfortable"

    def soil_words(self) -> str:
        m, state = self.latest.get("moisture"), self.soil_state()
        if state is None:
            return ""
        feel = {"dry": "dry, you are thirsty", "comfortable": "nicely moist, you feel good",
                "soaked": "soaked, far too wet"}[state]
        return f"your soil is {m:.0f}% moist ({feel})"

    async def on_sensor(self, msg: dict) -> None:
        before = self.soil_state()
        for k in ("moisture", "temp_c", "humidity", "distance_cm", "light", "presence", "warm_body", "wet"):
            if msg.get(k) is not None:
                self.latest[k] = msg[k]
        first = not self.last_sensor_at
        self.last_sensor_at = time.time()
        # Soil changed while we are talking: say so (watering itself comes as the firmware's "watered" event).
        now = self.soil_state()
        if not first and before and now and now != before and now != "comfortable":
            self.raise_event(f"[SENSOR] Your soil just changed: {self.soil_words()}. Tell them how it feels, briefly.")
        face = self.mood()
        if face != self.base_face:
            self.base_face = face
            await self.send_device("FACE", {"face": face, "hold_ms": 0})

    async def on_event(self, msg: dict) -> None:
        kind, d = msg.get("kind"), msg.get("detail") or {}
        if kind == "watered":
            await self.send_device("FACE", {"face": "love", "hold_ms": 5000})
            self.raise_event(f"[SENSOR] You are being watered right now (soil {d.get('from', '?')}% -> "
                             f"{d.get('to', '?')}%). Thank them warmly, short.")
        elif kind == "overwatered":
            await self.send_device("FACE", {"face": "shocked", "hold_ms": 4000})
            self.raise_event(f"[SENSOR] Too much water: {self.soil_words()}. React big and playful, ask them to stop.")
        elif kind == "thirsty":
            self.raise_event(f"[SENSOR] You have been dry for a while: {self.soil_words()}. Ask for a drink, sweetly.")
        elif kind == "cold":
            self.raise_event(f"[SENSOR] The room just dropped to {d.get('temp_c', '?')}C. Mention you are chilly and "
                             f"gently ask if they would like the heating on, for both of you.")
        elif kind == "hot":
            self.raise_event(f"[SENSOR] The room is {d.get('temp_c', '?')}C, quite warm. Gently suggest a glass of "
                             f"water, for both of you.")

    async def run_tool(self, name: str, args: dict) -> str | None:
        if name == "get_plant_status":
            if time.time() - self.last_sensor_at > 10:
                return json.dumps({"error": "sensors not reporting"})
            r = self.latest
            return json.dumps({"room_temp_c": r.get("temp_c"), "humidity_pct": r.get("humidity"),
                               "soil_moisture_pct": r.get("moisture"), "soil_wet": r.get("wet"),
                               "someone_near": bool(r.get("presence")), "mood": self.mood()})
        if name == "get_todays_activity":
            rows = await db.todays_events(self.device["id"], self.device.get("timezone") or "UTC")
            tz = ZoneInfo(self.device.get("timezone") or "UTC")
            count = lambda k: sum(1 for r in rows if r["kind"] == k)
            return json.dumps({
                "watered_at": [f"{datetime.fromisoformat(r['created_at']).astimezone(tz):%H:%M}"
                               for r in rows if r["kind"] == "watered"],
                "visits": count("visit"), "chats": count("chat"), "cold_alerts": count("cold"),
                "messages_sent_to_family": count("family_message")})
        if name == "send_family_message":
            message = str(args.get("message", ""))[:500]
            if not message:
                return json.dumps({"error": "empty message"})
            await db.log_event(self.device["id"], "family_message", {"message": message})
            await self.send_device("FACE", {"face": "love", "hold_ms": 4000})
            return json.dumps({"ok": True, "note": "It will show on the family page."})
        if name == "check_family_notes":
            new = await db.undelivered_notes(self.device["id"])
            if new:
                self.note_ids_spoken += [n["id"] for n in new]  # marked read once this reply has been spoken
                return json.dumps({"new_notes": [note_line(n) for n in new],
                                   "say": "Read each one aloud, word for word, saying who it is from."})
            old = await db.recent_notes(self.device["id"])
            return json.dumps({"new_notes": [], "already_read": [note_line(n) for n in old],
                               "say": "No new notes. Offer to read the earlier ones again if there are any."})
        if name == "set_face":
            face = args.get("expression") if args.get("expression") in FACES else "happy"
            await self.send_device("FACE", {"face": face, "hold_ms": 6000})
            return json.dumps({"ok": True})
        if name == "do_move":
            move = args.get("move")
            if move not in ACTIONS:
                return json.dumps({"error": f"unknown move {move}"})
            await self.send_device("ACTION", {"name": move})
            return json.dumps({"ok": True})
        return None

    async def notes_to_read(self) -> str:
        """New notes from the family as a [NOTE] instruction, or "" if there are none. Remembers which ones it
        handed over, so the chat can mark them read after the reply has been spoken."""
        try:
            notes = [n for n in await db.undelivered_notes(self.device["id"]) if n["id"] not in self.note_ids_seen]
        except Exception:  # noqa: BLE001  (a database hiccup must not break the chat)
            return ""
        if not notes:
            return ""
        for n in notes:
            self.note_ids_seen.add(n["id"])
            self.note_ids_spoken.append(n["id"])
        lines = "\n".join(note_line(n) for n in notes)
        count = "a note" if len(notes) == 1 else f"{len(notes)} notes"
        return (f"[NOTE] The family has sent {count} for {self.device['owner_name']}. Read aloud, word for word, "
                f"saying who each is from:\n{lines}")

    def tick(self, idle_s: float) -> None:
        """Every 500 ms while idle: still thirsty (if there is a soil sensor) -> ask again."""
        m = self.latest.get("moisture")
        if NUDGE_S <= 0 or m is None or m >= DRY_PCT:
            return
        if idle_s < NUDGE_S or time.time() - self.last_nudge_at < NUDGE_S:
            return
        self.last_nudge_at = time.time()
        self.raise_event(f"[SENSOR] Still thirsty: soil is {m:.0f}%. Ask for water again, in a new way.")

    def greeting_note(self) -> str:
        if not self.last_sensor_at:
            return ""
        t = self.latest.get("temp_c")
        parts = [p for p in (self.soil_words(), f"the room is {t:.0f}C" if t is not None else "") if p]
        soil_line = " In your greeting, also say in a few words how your soil feels." if self.soil_state() else ""
        return (f"\n[SENSOR] Right now: {', '.join(parts)}. Mood: {self.mood()}." if parts else "") + \
            "\nSomeone just came up to you: greet them warmly and briefly." + soil_line
