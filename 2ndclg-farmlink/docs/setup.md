# Farmilink Saathi Setup

## Prerequisites
- Python 3.11+
- Node.js 18+
- PostgreSQL (existing Farmilink DB)
- Sarvam AI API key

## Backend setup

```bash
cd saathi/backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
# Fill SARVAM_API_KEY, FARMILINK_API_URL, FARMILINK_API_KEY
# Launch from saathi/ — main.py uses package-relative imports, so the app
# must be addressed as `backend.main`, not `main`.
cd ..
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

## Frontend setup

```bash
cd /path/to/farmlink
npm install
npm run dev
```

## Connect frontend to voice backend

In development, ensure:
- Frontend runs on `http://localhost:5173`
- Backend runs on `http://localhost:8000`
- `WS_ALLOWED_ORIGINS` includes `http://localhost:5173`

## Connect to Farmilink backend

Ensure:
- `FARMILINK_API_URL` points to existing Express server (default `http://localhost:3001/api`)
- `FARMILINK_API_KEY` matches server middleware auth if required

## Run tests

```bash
cd saathi/backend
pytest tests/ -v
```

## Run everything at once

From the repository root (Git Bash on Windows, or any POSIX shell):

```bash
./start-all.sh   # boots all three services, tails nothing, logs to files
./stop-all.sh    # kills whatever is listening on 3001 / 5173 / 8000
```

| Service            | Command                                                     | URL                     | Log                              |
| ------------------ | ----------------------------------------------------------- | ----------------------- | -------------------------------- |
| API server         | `cd server && npx tsx src/index.ts`                          | `http://localhost:3001` | `server-dev.log`                 |
| Web app            | `npx vite --port 5173 --host`                                | `http://localhost:5173` | `frontend-run.log`               |
| Saathi voice agent | `cd saathi && uvicorn backend.main:app --port 8000`          | `http://localhost:8000` | `saathi/backend/saathi-run.log`  |

Vite proxies `/api` to the API server on port 3001, so the frontend can use
relative paths in the browser.

## Production notes
- Replace in-memory `SessionManager` with Redis
- Add rate limiting and auth on `/ws/voice`
- Use HTTPS/WSS
- Set `SESSION_TIMEOUT_SECS` appropriately
- Enable structured logging to your observability stack
