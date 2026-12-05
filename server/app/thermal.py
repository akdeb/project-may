"""The live heat-map: the latest 8x8 thermal frame per plant, in memory only (nothing is stored).

    board  -> POST /thermal          {"grid": [64 ints, tenths of a degree C]}   ~1 per second (HTTP when idle,
                                                                                   inside the sensor frame during a chat)
    web    -> GET  /thermal/latest   -> {"grid": [...], "age_ms": 420} or {"grid": null}
Both use Authorization: Bearer <device_key>. The web app calls it from its family-only route, never the browser.
"""
from __future__ import annotations

import time

_latest: dict[str, tuple[float, list[int]]] = {}  # device id -> (when, grid)


def put(device_id: str, grid) -> bool:
    if not isinstance(grid, list) or len(grid) != 64:
        return False
    try:
        _latest[device_id] = (time.time(), [int(v) for v in grid])
    except (TypeError, ValueError):
        return False
    return True


def latest(device_id: str) -> dict:
    item = _latest.get(device_id)
    if not item or time.time() - item[0] > 30:  # stale: the board is off or out of range
        return {"grid": None}
    return {"grid": item[1], "age_ms": int((time.time() - item[0]) * 1000)}
