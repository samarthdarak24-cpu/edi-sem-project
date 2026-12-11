# Farmilink Saathi

Multilingual AI voice assistant for the Farmilink agricultural platform. Supports Hindi, Marathi, English, and Hinglish. Connects to existing Farmilink backend APIs via predefined safe tools.

## Architecture

```
Browser Audio
    ↓
Pipecat WebSocket Transport
    ↓
Sarvam Saaras v3 (STT)
    ↓
Sarvam 105b (LLM + Function Calling)
    ↓
Sarvam Bulbul v3 (TTS)
    ↓
Browser Audio

Tools → Farmilink Backend REST APIs
```

## Requirements

- Python 3.11+
- Node.js 18+
- PostgreSQL (existing Farmilink DB)
- Sarvam AI API key

## Quick start

### Backend

```bash
cd saathi/backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env

# Run from inside saathi/ — main.py uses package-relative imports, so uvicorn
# has to be pointed at `backend.main`, not `main`.
cd ..
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

From the repo root, `./start-all.sh` boots the API server, the web app and this
service together.

### Frontend

```bash
npm install
npm run dev
```

## Configuration

See `.env.example` in `saathi/backend/`.

Key variables:
- `SARVAM_API_KEY` - Sarvam AI subscription key
- `FARMILINK_API_URL` - Existing Farmilink API URL
- `FARMILINK_API_KEY` - API key for Farmilink backend
- `WS_ALLOWED_ORIGINS` - Frontend origins for WebSocket
- `STT_MODEL` - Sarvam STT model (default `saaras:v3`)

### LLM / conversational engine
The voice agent's brain is selectable via `LLM_SERVICE`:

- `LLM_SERVICE=sarvam` (default) - uses `SARVAM_API_KEY` + `LLM_MODEL` (Sarvam 105B). Real-time and works out of the box with your Sarvam key.
- `LLM_SERVICE=gemini` - uses `GEMINI_API_KEY` + `GEMINI_MODEL` (default `gemini-2.5-flash`). Get a key at https://aistudio.google.com/apikey. Best for broad "full conversational help" beyond the farm tools.

The system prompt is configured so the agent always holds a real conversation (answers general questions about weather, MSP, crop practices, schemes, etc.) and only calls tools when exact live data is needed.

## Adding new tools

1. Define async function in `saathi/backend/tools/<domain>.py`
2. Add `FunctionTool(your_fn)` to `saathi/backend/tools/__init__.py`
3. Return `ui_action` dict for frontend-safe actions

## Adding new languages

1. Update `saathi/backend/pipeline/language.py` detection rules
2. Add role prompt in `saathi/backend/prompts/`
3. Update TTS voice/language mapping

## Testing

```bash
cd saathi/backend
pytest tests/ -v
```

## Security

- Voice agent never requests passwords, OTPs, PINs, or payment credentials
- Frontend executes only safe predefined UI actions
- Backend validates all tool inputs server-side
- Sensitive fields excluded from logs

## Production deployment

- Replace in-memory session store with Redis
- Add authentication to `/ws/voice`
- Use HTTPS/WSS
- Configure rate limiting
- Enable observability (metrics, traces)
- Set appropriate session timeouts
