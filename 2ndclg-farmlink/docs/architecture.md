# Farmilink Saathi Architecture

## Overview

Farmilink Saathi is a multilingual AI voice assistant integrated into the Farmilink agricultural platform. It uses Pipecat for real-time voice pipeline orchestration, Sarvam for STT/TTS/LLM, and connects to the existing Farmilink backend APIs.

## High-level flow

```
Browser Audio -> Pipecat Transport -> STT (Sarvam) -> LLM (Sarvam) -> TTS (Sarvam) -> Browser Audio
                                                         |
                                                    Tool Calls
                                                         |
                                              Farmilink Backend APIs
```

## Components

### Backend (`saathi/backend/`)
- `main.py`: FastAPI app exposing `/api/start`, `/ws/voice`, `/ws/control`
- `pipeline/voice_pipeline.py`: Builds and runs the Pipecat pipeline
- `pipeline/language.py`: Language detection for Hindi/Marathi/English/Hinglish
- `tools/`: Predefined safe tool functions mapped to Farmilink backend APIs
- `services/farmilink_api.py`: Reusable API client with auth, retries, and error handling
- `services/session.py`: In-memory session manager for context and history
- `prompts/`: System and role-specific prompts optimized for short spoken responses

### Frontend (`src/`)
- `hooks/useVoiceAgent.ts`: React hook managing Pipecat client lifecycle
- `components/VoiceAssistant/`: Glassmorphism voice widget (button, panel, transcript, status)
- `components/VoiceControlledUI/`: Safe predefined navigation/form tools
- `types/voice.ts`: TypeScript interfaces for voice state, transcripts, and UI actions

## Transport isolation

The backend uses `FastAPIWebsocketTransport` with `ProtobufFrameSerializer`. The frontend uses `@pipecat-ai/websocket-transport`. This can be replaced by Daily/WebRTC/WebSocket transports without changing tools or prompts.

## Security

- No passwords/OTPs collected via voice
- Frontend exposes only safe action IDs
- Backend validates all tool arguments server-side
- Structured logging excludes sensitive fields
