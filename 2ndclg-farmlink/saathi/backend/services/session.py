import time
import uuid
from typing import Optional


class Session:
    def __init__(self, session_id: str, user_id: Optional[str] = None, role: Optional[str] = None):
        self.id = session_id
        self.user_id = user_id
        self.role = role
        # JWT for the authenticated Farmilink user (optional; guests have none).
        self.user_token: Optional[str] = None
        self.created_at = time.time()
        self.last_active_at = time.time()
        # Conversation memory: crop/quantity/location/quality/availability etc.
        self.context: dict = {}
        self.history: list = []

    def touch(self):
        self.last_active_at = time.time()

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content, "ts": time.time()})
        self.touch()


class SessionManager:
    def __init__(self):
        self._sessions: dict[str, Session] = {}

    def create(self, user_id: Optional[str] = None, role: Optional[str] = None) -> Session:
        session_id = str(uuid.uuid4())
        session = Session(session_id=session_id, user_id=user_id, role=role)
        self._sessions[session_id] = session
        return session

    def get_or_create(self, session_id: Optional[str] = None) -> Session:
        if session_id and session_id in self._sessions:
            session = self._sessions[session_id]
            session.touch()
            return session
        return self.create()

    def get(self, session_id: str) -> Optional[Session]:
        session = self._sessions.get(session_id)
        if session:
            session.touch()
        return session

    def remove(self, session_id: str):
        self._sessions.pop(session_id, None)

    def cleanup_stale(self, timeout_secs: int = 1800):
        now = time.time()
        stale = [sid for sid, s in self._sessions.items() if now - s.last_active_at > timeout_secs]
        for sid in stale:
            self.remove(sid)


session_manager = SessionManager()
