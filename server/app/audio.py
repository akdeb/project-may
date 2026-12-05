"""Speaker audio for the board: PCM16 -> Opus packets, plus a soft-limited loudness boost.

Copied from elato-pyserver's app/audio_codecs.py (the board's Opus decoder takes any sample rate).
"""
from __future__ import annotations

import av
import numpy as np


class OpusPacketizer:
    def __init__(self, sample_rate: int = 24000, bit_rate: int = 32000, frame_ms: int = 120):
        self.sample_rate = sample_rate
        self._codec = av.CodecContext.create("libopus", "w")
        self._codec.sample_rate = sample_rate
        self._codec.rate = sample_rate
        self._codec.layout = "mono"
        self._codec.format = "s16"
        self._codec.bit_rate = bit_rate
        self._codec.options = {"application": "voip", "frame_duration": str(frame_ms), "complexity": "10",
                               "vbr": "constrained"}
        self._codec.open()
        self._frame_bytes = int(sample_rate * frame_ms / 1000) * 2
        self._buf = bytearray()

    def push(self, pcm: bytes) -> list[bytes]:
        out: list[bytes] = []
        self._buf.extend(pcm)
        while len(self._buf) >= self._frame_bytes:
            chunk = bytes(self._buf[: self._frame_bytes])
            del self._buf[: self._frame_bytes]
            frame = av.AudioFrame.from_ndarray(np.frombuffer(chunk, dtype=np.int16).reshape(1, -1),
                                               format="s16", layout="mono")
            frame.sample_rate = self.sample_rate
            out.extend(bytes(p) for p in self._codec.encode(frame))
        return out

    def flush(self) -> list[bytes]:
        if not self._buf:
            return []
        padded = bytes(self._buf) + b"\x00" * (self._frame_bytes - len(self._buf))
        self._buf.clear()
        return self.push(padded)

    def reset(self) -> None:
        self._buf.clear()


def boost(pcm: bytes, gain_db: float) -> bytes:
    """Loudness boost with tanh soft clipping, for the tiny speaker. 0 dB = unchanged."""
    if not gain_db or not pcm:
        return pcm
    x = np.tanh(np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0 * 10 ** (gain_db / 20))
    np.clip(x, -0.999, 0.999, out=x)
    return (x * 32767).astype(np.int16).tobytes()
