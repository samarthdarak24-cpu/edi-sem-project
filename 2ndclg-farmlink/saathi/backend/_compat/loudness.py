"""Pure-Python fallback for the ``loudness`` package.

The compiled ``loudness`` extension is blocked by Windows Application Control
on this machine. Pipecat only uses ``integrated_loudness`` to estimate audio
level, so an RMS-based LUFS approximation is sufficient here.
"""

import math

import numpy as np


def integrated_loudness(data, sample_rate):  # noqa: ARG001 - API compatibility
    """Return an approximate integrated loudness in LUFS.

    ``data`` is a float array of audio samples; ``sample_rate`` is accepted for
    API compatibility. Silence returns ``-inf``, matching the original package.
    """
    samples = np.asarray(data, dtype=np.float64)
    if samples.size == 0:
        return float("-inf")

    rms = float(np.sqrt(np.mean(samples * samples)))
    if rms == 0.0:
        return float("-inf")

    return -0.691 + 20.0 * math.log10(rms)
