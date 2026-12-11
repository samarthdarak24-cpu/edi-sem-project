"""N-09: optional server-side Google STT/TTS behind a feature flag.

The default provider is ``browser`` — the React client uses the Web Speech API
(``VoiceInput.tsx`` / ``speakText``) and no audio leaves the device. Setting
``VOICE_PROVIDER=google`` switches the client and these endpoints to Google
Cloud Speech-to-Text / Text-to-Speech.

No provider credentials are configured in this repository. When the flag is on
but ``GOOGLE_API_KEY`` is unset, the endpoints return HTTP 503 with an explicit
message instead of pretending to work. Bhashini is recognised as a flag value
but its ULCA pipeline adapter is not implemented; it returns HTTP 501.
"""
from __future__ import annotations

import os

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..security import require

router = APIRouter(prefix="/api", tags=["voice"])

LANGUAGES = ["en", "hi", "mr", "kn", "te", "ta", "pa"]
LOCALES = {
    "en": "en-IN",
    "hi": "hi-IN",
    "mr": "mr-IN",
    "kn": "kn-IN",
    "te": "te-IN",
    "ta": "ta-IN",
    "pa": "pa-IN",
}


def _provider() -> str:
    return (os.getenv("VOICE_PROVIDER") or "browser").strip().lower()


def _api_key() -> str:
    return (os.getenv("GOOGLE_API_KEY") or os.getenv("GOOGLE_STT_TTS_API_KEY") or "").strip()


def _require_google() -> str:
    provider = _provider()
    if provider == "browser":
        raise HTTPException(
            400,
            "VOICE_PROVIDER=browser: use the Web Speech API in the client, not this endpoint",
        )
    if provider == "bhashini":
        raise HTTPException(
            501,
            "Bhashini ULCA adapter is not implemented; set VOICE_PROVIDER=google "
            "or keep the browser provider",
        )
    if provider != "google":
        raise HTTPException(400, f"unknown VOICE_PROVIDER '{provider}'")
    key = _api_key()
    if not key:
        raise HTTPException(
            503,
            "VOICE_PROVIDER=google but GOOGLE_API_KEY is not set; "
            "configure the key or switch back to the browser provider",
        )
    return key


def _locale(language: str) -> str:
    return LOCALES.get(language, "en-IN")


@router.get("/voice/config")
def voice_config() -> dict:
    """Public capability probe used by the client to decide which path to use."""
    provider = _provider()
    configured = provider == "browser" or (provider == "google" and bool(_api_key()))
    return {
        "provider": provider,
        "configured": configured,
        "languages": LANGUAGES,
        "locales": LOCALES,
        "notes": {
            "browser": "Web Speech API runs locally in the browser; no audio is uploaded.",
            "google": "Google Cloud STT/TTS; requires GOOGLE_API_KEY.",
            "bhashini": "Recognised flag value; adapter not implemented (HTTP 501).",
        }.get(provider, "unknown provider"),
    }


class STTIn(BaseModel):
    audio_base64: str = Field(min_length=1)
    language: str = "en"
    mime_type: str = "audio/webm;codecs=opus"


@router.post("/voice/stt")
async def speech_to_text(
    payload: STTIn,
    _user: dict = Depends(require("FARMER", "FPO", "BUYER", "ADMIN")),
) -> dict:
    """Transcribe a short clip with Google Cloud Speech-to-Text (REST v1)."""
    key = _require_google()
    body = {
        "config": {
            "encoding": "WEBM_OPUS",
            "sampleRateHertz": 48000,
            "languageCode": _locale(payload.language),
            "enableAutomaticPunctuation": True,
        },
        "audio": {"content": payload.audio_base64},
    }
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                "https://speech.googleapis.com/v1/speech:recognize",
                params={"key": key},
                json=body,
            )
    except httpx.HTTPError as exc:  # pragma: no cover - needs network + key
        raise HTTPException(502, f"Google STT request failed: {exc}") from exc
    if response.status_code >= 400:
        raise HTTPException(502, f"Google STT error {response.status_code}: {response.text[:300]}")
    results = response.json().get("results", [])
    transcript = " ".join(
        result.get("alternatives", [{}])[0].get("transcript", "").strip()
        for result in results
    ).strip()
    return {
        "transcript": transcript,
        "provider": "google",
        "language": payload.language,
        "model_version": "google-speech-v1",
    }


class TTSIn(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    language: str = "en"


@router.post("/voice/tts")
async def text_to_speech(
    payload: TTSIn,
    _user: dict = Depends(require("FARMER", "FPO", "BUYER", "ADMIN")),
) -> dict:
    """Synthesise speech with Google Cloud Text-to-Speech (REST v1)."""
    key = _require_google()
    body = {
        "input": {"text": payload.text},
        "voice": {"languageCode": _locale(payload.language), "ssmlGender": "FEMALE"},
        "audioConfig": {"audioEncoding": "MP3"},
    }
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                "https://texttospeech.googleapis.com/v1/text:synthesize",
                params={"key": key},
                json=body,
            )
    except httpx.HTTPError as exc:  # pragma: no cover - needs network + key
        raise HTTPException(502, f"Google TTS request failed: {exc}") from exc
    if response.status_code >= 400:
        raise HTTPException(502, f"Google TTS error {response.status_code}: {response.text[:300]}")
    audio = response.json().get("audioContent")
    if not audio:
        raise HTTPException(502, "Google TTS returned no audioContent")
    return {
        "audio_base64": audio,
        "mime_type": "audio/mpeg",
        "provider": "google",
        "language": payload.language,
        "model_version": "google-tts-v1",
    }
