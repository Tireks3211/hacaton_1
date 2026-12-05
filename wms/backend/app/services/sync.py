import asyncio
from fastapi import WebSocket

class SyncHub:
    def __init__(self):
        self.connections: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket, *, accepted: bool = False):
        if not accepted:
            await websocket.accept()
        self.connections.add(websocket)

    def disconnect(self, websocket: WebSocket):
        self.connections.discard(websocket)

    async def publish(self, message='changed'):
        dead = []
        for ws in list(self.connections):
            try:
                await ws.send_json({'type': message})
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

hub = SyncHub()

def bump_version(db):
    from app.models import AppState
    state = db.get(AppState, 1)
    if state is None:
        state = AppState(id=1, version=1)
        db.add(state)
        db.flush()
    state.version += 1
    return state.version
