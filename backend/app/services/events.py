import asyncio
import json
from collections import defaultdict
from threading import Lock
from typing import Any, AsyncGenerator, Dict, Set

_SUBSCRIBERS: Dict[str, Set[tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]]] = defaultdict(set)
_SUB_LOCK = Lock()


def publish_user_event(user_id: str, event_type: str, payload: Dict[str, Any]) -> None:
    """Broadcast a real-time SSE event to all active connections for a user."""
    message = f"event: {event_type}\ndata: {json.dumps(payload)}\n\n"
    with _SUB_LOCK:
        targets = list(_SUBSCRIBERS.get(user_id, ()))
    for loop, queue in targets:
        if not loop.is_closed():
            loop.call_soon_threadsafe(queue.put_nowait, message)


async def subscribe_user_events(user_id: str) -> AsyncGenerator[str, None]:
    """Yield formatted SSE events for an authenticated user."""
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[str] = asyncio.Queue()
    entry = (loop, queue)
    with _SUB_LOCK:
        _SUBSCRIBERS[user_id].add(entry)
    try:
        yield f"event: connected\ndata: {json.dumps({'status': 'connected'})}\n\n"
        while True:
            try:
                msg = await asyncio.wait_for(queue.get(), timeout=20.0)
                yield msg
            except asyncio.TimeoutError:
                yield ": keepalive\n\n"
    finally:
        with _SUB_LOCK:
            _SUBSCRIBERS[user_id].discard(entry)
            if not _SUBSCRIBERS[user_id]:
                _SUBSCRIBERS.pop(user_id, None)
