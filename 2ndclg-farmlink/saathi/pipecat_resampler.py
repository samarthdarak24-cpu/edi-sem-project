"""Pure-Python fallback for the ``pipecat_resampler`` C extension.

Some Windows machines block the compiled ``_resampler.pyd`` through an
Application Control policy.  Launching Saathi with::

    cd saathi
    python -m uvicorn backend.main:app --host 127.0.0.1 --port 8001

puts ``saathi/`` first on ``sys.path``, so this module shadows the installed
extension.  One-shot resampling uses ``soxr`` (already a Pipecat dependency);
streaming chunks use linear interpolation with a fractional sample position,
which keeps output paced with input.  Audio quality is lower than the
windowed-sinc C kernel, but the service and voice pipeline still run.

On machines where the C extension loads normally, this file is never used.
"""
from __future__ import annotations

import numpy as np

try:
    import soxr
except ImportError:  # pragma: no cover - soxr ships with pipecat
    soxr = None


def _pcm_frames(audio, channels: int) -> np.ndarray:
    return np.frombuffer(bytes(audio), dtype="<i2").reshape(-1, channels)


def _to_bytes(frames: np.ndarray) -> bytes:
    return np.clip(np.rint(frames), -32768, 32767).astype("<i2").tobytes()


class Resampler:
    """One-shot resampler for 16-bit PCM (same shape as the C class)."""

    def __init__(self, in_rate: int, out_rate: int, channels: int = 1) -> None:
        self._in_rate = int(in_rate)
        self._out_rate = int(out_rate)
        self._channels = int(channels)

    @property
    def in_rate(self) -> int:
        return self._in_rate

    @property
    def out_rate(self) -> int:
        return self._out_rate

    @property
    def channels(self) -> int:
        return self._channels

    @property
    def kernel(self) -> str:
        return "soxr" if soxr is not None else "linear-python"

    def resample(self, audio) -> bytes:
        frames = _pcm_frames(audio, self._channels)
        if frames.size == 0 or self._in_rate == self._out_rate:
            return frames.astype("<i2", copy=False).tobytes()
        if soxr is not None:
            out = soxr.resample(frames, self._in_rate, self._out_rate)
            return _to_bytes(out)

        count = max(1, int(round(frames.shape[0] * self._out_rate / self._in_rate)))
        x = np.linspace(0, frames.shape[0] - 1, count)
        i0 = np.floor(x).astype(int)
        i1 = np.minimum(i0 + 1, frames.shape[0] - 1)
        frac = (x - i0)[:, None]
        return _to_bytes(frames[i0] * (1 - frac) + frames[i1] * frac)


class StreamResampler:
    """Streaming resampler whose output keeps pace with its input."""

    def __init__(self, in_rate: int, out_rate: int, channels: int = 1) -> None:
        self._in_rate = int(in_rate)
        self._out_rate = int(out_rate)
        self._channels = int(channels)
        self._buffer = np.empty((0, self._channels), dtype=np.float64)
        self._position = 0.0  # input frames already emitted, fractional
        self._total_in = 0

    @property
    def in_rate(self) -> int:
        return self._in_rate

    @property
    def out_rate(self) -> int:
        return self._out_rate

    @property
    def channels(self) -> int:
        return self._channels

    @property
    def delay(self) -> int:
        return 0

    @property
    def kernel(self) -> str:
        return "linear-python"

    def process(self, audio) -> bytes:
        chunk = _pcm_frames(audio, self._channels).astype(np.float64)
        if chunk.size == 0:
            return b""
        self._buffer = np.concatenate((self._buffer, chunk))
        self._total_in += chunk.shape[0]

        target = int(np.floor(self._total_in * self._out_rate / self._in_rate))
        produced = int(np.floor(self._position))
        needed = target - produced
        if needed <= 0:
            return b""

        step = self._in_rate / self._out_rate
        x = self._position + np.arange(1, needed + 1) * step
        i0 = np.floor(x).astype(int)
        i1 = np.minimum(i0 + 1, self._buffer.shape[0] - 1)
        frac = (x - i0)[:, None]
        out = self._buffer[i0] * (1 - frac) + self._buffer[i1] * frac
        self._position = float(target)

        # Keep only the few frames needed to interpolate the next chunk.
        keep_from = max(0, int(np.floor(self._position)) - 2)
        if keep_from:
            self._buffer = self._buffer[keep_from:]
            self._position -= keep_from
        return _to_bytes(out)

    def flush(self) -> bytes:
        return b""

    def reset(self) -> None:
        self._buffer = np.empty((0, self._channels), dtype=np.float64)
        self._position = 0.0
        self._total_in = 0
