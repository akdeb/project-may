"""Supabase over its REST API (PostgREST), with the service-role key. Tables: supabase/migrations/."""
from __future__ import annotations

import os
from datetime import datetime
from zoneinfo import ZoneInfo

import httpx

URL = os.getenv("SUPABASE_URL", "").rstrip("/")
KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")

_client: httpx.AsyncClient | None = None


def client() -> httpx.AsyncClient:
    global _client
    if not URL or not KEY:
        raise RuntimeError("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see server/.env.example)")
    if _client is None:
        _client = httpx.AsyncClient(
            base_url=f"{URL}/rest/v1",
            headers={"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"},
            timeout=10,
        )
    return _client


async def get_device(device_key: str) -> dict | None:
    r = await client().get("/devices", params={"select": "*", "device_key": f"eq.{device_key}"})
    r.raise_for_status()
    rows = r.json()
    if not rows:
        return None
    await client().patch("/devices", params={"id": f"eq.{rows[0]['id']}"},
                         json={"last_seen_at": datetime.now(ZoneInfo("UTC")).isoformat()})
    return rows[0]


async def add_conversation(device_id: str, role: str, content: str) -> None:
    if content.strip():
        await client().post("/conversations", json={"device_id": device_id, "role": role, "content": content.strip()})


async def log_event(device_id: str, kind: str, detail: dict | None = None) -> None:
    r = await client().post("/events", json={"device_id": device_id, "kind": kind, "detail": detail or {}})
    r.raise_for_status()


async def recent_conversations(device_id: str, limit: int = 20) -> list[dict]:
    r = await client().get("/conversations", params={
        "select": "role,content,created_at", "device_id": f"eq.{device_id}",
        "order": "created_at.desc", "limit": str(limit)})
    return list(reversed(r.json())) if r.is_success else []


async def todays_events(device_id: str, timezone: str) -> list[dict]:
    tz = ZoneInfo(timezone)
    midnight = datetime.now(tz).replace(hour=0, minute=0, second=0, microsecond=0)
    r = await client().get("/events", params={
        "select": "kind,created_at,detail", "device_id": f"eq.{device_id}",
        "created_at": f"gte.{midnight.isoformat()}", "order": "created_at"})
    return r.json() if r.is_success else []


# ---- notes: family -> Gran (supabase/migrations/*_notes.sql) ---------------------------------

# "*" so a sender-name column on notes is picked up as soon as it exists (see sprout.note_line).
_NOTE_SELECT = "*,family_member:family_members(name,relationship)"


async def undelivered_notes(device_id: str) -> list[dict]:
    """Notes Sprout has not read aloud yet, oldest first."""
    r = await client().get("/notes", params={"select": _NOTE_SELECT, "device_id": f"eq.{device_id}",
                                             "delivered_at": "is.null", "order": "created_at", "limit": "5"})
    return r.json() if r.is_success else []


async def recent_notes(device_id: str, limit: int = 3) -> list[dict]:
    """The last few notes, read or not (for "read me that again")."""
    r = await client().get("/notes", params={"select": _NOTE_SELECT, "device_id": f"eq.{device_id}",
                                             "order": "created_at.desc", "limit": str(limit)})
    return list(reversed(r.json())) if r.is_success else []


async def mark_notes_delivered(ids: list[str]) -> None:
    if not ids:
        return
    r = await client().patch("/notes", params={"id": f"in.({','.join(ids)})", "delivered_at": "is.null"},
                             json={"delivered_at": datetime.now(ZoneInfo("UTC")).isoformat()})
    r.raise_for_status()
