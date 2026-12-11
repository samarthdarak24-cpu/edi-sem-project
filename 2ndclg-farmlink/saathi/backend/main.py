import json
from urllib.parse import urlencode

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .config import settings
from .services.logging import logger
from .services.session import session_manager
from .services.farmilink_api import api_client, FarmilinkAPIError
from .pipeline.voice_pipeline import VoicePipeline
from pipecat.transports.websocket.fastapi import FastAPIWebsocketParams, FastAPIWebsocketTransport
from pipecat.serializers.protobuf import ProtobufFrameSerializer


class StartResponse(BaseModel):
    sessionId: str
    wsUrl: str
    controlWsUrl: str


app = FastAPI(title="Farmilink Saathi Voice Agent")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ws_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "farmilink-saathi"}


@app.post("/api/start")
async def start():
    session = session_manager.create()
    query = urlencode({"session_id": session.id})
    return JSONResponse({
        "sessionId": session.id,
        "wsUrl": f"ws://localhost:{settings.port}/ws/voice?{query}",
        "controlWsUrl": f"ws://localhost:{settings.port}/ws/control?{query}",
    })


@app.websocket("/ws/voice")
async def voice_websocket(websocket: WebSocket):
    await websocket.accept()
    session = session_manager.get_or_create(websocket.query_params.get("session_id"))
    session_id = session.id
    logger.info(f"Voice session started: {session_id}")

    transport = FastAPIWebsocketTransport(
        websocket=websocket,
        params=FastAPIWebsocketParams(
            audio_in_enabled=True,
            audio_out_enabled=True,
            add_wav_header=False,
            serializer=ProtobufFrameSerializer(),
        ),
    )

    pipeline = VoicePipeline(transport=transport, session_id=session_id)
    try:
        await pipeline.run()
    except Exception as e:
        logger.error(f"Voice session error: {e}")
    finally:
        session_manager.remove(session_id)
        logger.info(f"Voice session ended: {session_id}")


@app.websocket("/ws/control")
async def control_websocket(websocket: WebSocket):
    await websocket.accept()
    session = session_manager.get_or_create(websocket.query_params.get("session_id"))
    session_id = session.id
    await websocket.send_text(json.dumps({"type": "session", "session_id": session_id}))
    try:
        while True:
            message = await websocket.receive_text()
            data = json.loads(message)
            msg_type = data.get("type")

            if msg_type == "auth":
                token = data.get("token")
                if token:
                    session.user_token = token
                    session.context["user_token"] = token
                    try:
                        profile = await api_client.get_user_profile(token)
                        user = profile.get("user", profile) if isinstance(profile, dict) else {}
                        session.user_id = user.get("id")
                        session.role = str(user.get("role", "")).upper() or None
                    except FarmilinkAPIError as e:
                        logger.warning(f"Could not hydrate voice session profile: {e.message}")
                    await websocket.send_text(json.dumps({
                        "type": "auth_ok",
                        "session_id": session_id,
                        "role": session.role,
                    }))
                    logger.info(f"Control session authenticated: {session_id}")

            elif msg_type == "interrupt":
                logger.info("Interrupt received from frontend")
                await websocket.send_text(json.dumps({"type": "interrupted"}))

            elif msg_type == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))

    except WebSocketDisconnect:
        logger.info("Control client disconnected")
    except Exception as e:
        logger.error(f"Control websocket error: {e}")
    finally:
        if session_id:
            session_manager.remove(session_id)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
