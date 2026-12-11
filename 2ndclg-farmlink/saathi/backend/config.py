from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field
import os

# Resolve .env next to this file so the app boots the same way no matter which
# working directory uvicorn is launched from (e.g. `backend.main` from saathi/).
_ENV_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=_ENV_FILE, extra="ignore")

    # Sarvam
    sarvam_api_key: str = Field(default="", alias="SARVAM_API_KEY")
    # Sarvam speech/language providers are modular; swap these to change
    # provider without touching the pipeline code.
    stt_service: str = Field(default="sarvam", alias="STT_SERVICE")
    stt_model: str = Field(default="saaras:v3", alias="STT_MODEL")
    stt_language: str = Field(default="", alias="STT_LANGUAGE")  # empty = auto-detect
    tts_service: str = Field(default="sarvam", alias="TTS_SERVICE")
    tts_model: str = Field(default="bulbul:v3", alias="TTS_MODEL")
    tts_voice: str = Field(default="shubh", alias="TTS_VOICE")
    llm_service: str = Field(default="sarvam", alias="LLM_SERVICE")
    llm_model: str = Field(default="sarvam-105b", alias="LLM_MODEL")
    llm_base_url: str = Field(default="", alias="LLM_BASE_URL")
    llm_api_key: str = Field(default="", alias="LLM_API_KEY")

    # Gemini (only used when LLM_SERVICE=gemini). See saathi/README for how to get
    # a key from Google AI Studio. Used for full conversational help in the
    # voice agent; if empty, saathi falls back to the Sarvam LLM.
    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-2.5-flash", alias="GEMINI_MODEL")

    # Farmilink backend
    farmilink_api_url: str = Field(default="http://localhost:3001/api", alias="FARMILINK_API_URL")
    farmilink_api_key: str = Field(default="", alias="FARMILINK_API_KEY")

    # Server
    host: str = Field(default="0.0.0.0", alias="HOST")
    port: int = Field(default=8000, alias="PORT")
    # Stored as a plain string so a human-friendly comma-separated value in .env
    # (e.g. "http://localhost:5173,http://localhost:5170") does NOT get
    # JSON-parsed by pydantic-settings (which would raise on a bare comma
    # string). The `ws_allowed_origins` property below splits it into a list.
    ws_allowed_origins_raw: str = Field(
        default="http://localhost:5173", alias="WS_ALLOWED_ORIGINS"
    )
    pipecat_log_level: str = Field(default="INFO", alias="PIPECAT_LOG_LEVEL")

    @property
    def ws_allowed_origins(self) -> list[str]:
        raw = self.ws_allowed_origins_raw
        if isinstance(raw, list):
            return raw
        return [o.strip() for o in raw.split(",") if o.strip()]
    session_timeout_secs: int = Field(default=1800, alias="SESSION_TIMEOUT_SECS")
    # Greeting sent by the agent when a voice session connects.
    greeting_enabled: bool = Field(default=True, alias="GREETING_ENABLED")


settings = Settings()
