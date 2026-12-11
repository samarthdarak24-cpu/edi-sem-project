# N-09 — Google STT/TTS behind a feature flag

Status: implemented, flag-verified. No provider credentials are configured in
this repository, so the live Google call itself has **not** been exercised
here. The default path remains the on-device Web Speech API.

## Why a flag

The product must keep working offline / on low-end phones. Browser speech
recognition is free and keeps audio on the device, but quality varies by
browser. `VOICE_PROVIDER=google` upgrades speech to Google Cloud STT/TTS when
an operator supplies a key; it is never required for the rest of the app.

## Configuration

| Variable | Where | Default | Meaning |
|---|---|---|---|
| `VOICE_PROVIDER` | backend env | `browser` | `browser`, `google`, or `bhashini` |
| `GOOGLE_API_KEY` | backend env | unset | API key with Speech-to-Text + Text-to-Speech enabled |
| `VITE_VOICE_PROVIDER` | frontend build env | `browser` | Must match `VOICE_PROVIDER` so the client picks the same path |

Bhashini is recognised as a flag value but its ULCA pipeline adapter is not
implemented; the API returns HTTP 501 rather than pretending to work.

## Endpoints (backend)

- `GET /api/voice/config` — public capability probe:
  `{provider, configured, languages, locales, notes}`.
- `POST /api/voice/stt` — authenticated; body
  `{audio_base64, language, mime_type}`; Google REST v1 `speech:recognize`.
- `POST /api/voice/tts` — authenticated; body `{text, language}`; Google REST
  v1 `text:synthesize`, returns `audio_base64` (MP3).

When `VOICE_PROVIDER=google` and `GOOGLE_API_KEY` is unset, STT/TTS return
**HTTP 503** with an explicit message. Nothing is fabricated.

## Client behaviour

- Default (`browser`): `VoiceInput.tsx` uses `SpeechRecognition`; `speakText`
  uses `speechSynthesis`. No audio leaves the device.
- Flag on (`google`): `VoiceInput` records a short clip with `MediaRecorder`
  and posts it to `/api/voice/stt`; `speakText` posts to `/api/voice/tts` and
  plays the returned audio. If the server provider is unavailable, TTS logs a
  warning and falls back to on-device speech synthesis so the assistant stays
  usable.

## Verification performed

```powershell
# 1. Default: browser provider, no key needed
curl http://localhost:8080/api/voice/config
# {"provider":"browser","configured":true,...}

# 2. Flag on without a key: honest 503, not a fake transcript
#    (set VOICE_PROVIDER=google on the backend and restart)
curl http://localhost:8080/api/voice/config
# {"provider":"google","configured":false,...}
curl -X POST http://localhost:8080/api/voice/stt \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"audio_base64":"AAAA","language":"hi"}'
# HTTP 503: "VOICE_PROVIDER=google but GOOGLE_API_KEY is not set..."
```

Flag off/on behaviour is verified by the config probe and the 503 guard. A real
transcription test requires a funded Google Cloud key and a microphone; record
that separately when credentials exist.
