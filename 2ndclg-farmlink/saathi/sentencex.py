"""Pure-Python fallback for the ``sentencex`` C extension.

On some Windows machines Application Control blocks ``sentencex*.pyd``.
When Saathi is launched from ``saathi/`` this module precedes the installed
package on ``sys.path``.  ``segment(language, text)`` yields sentence spans
including their trailing whitespace, which is the contract Pipecat's
``utils.string`` relies on.  The C implementation is used on machines where
it loads normally.
"""
from __future__ import annotations

import re

_BOUNDARY = re.compile(
    r"(?<=[.!?;…।])(?=\s|$)|(?<=[。？！；])(?=\s|$)"
)


def segment(language: str, text: str):
    """Yield sentence spans with trailing whitespace preserved."""
    if not text:
        return
    start = 0
    for match in _BOUNDARY.finditer(text):
        end = match.start()
        if end > start:
            yield text[start:end]
            start = end
    if start < len(text):
        yield text[start:]
