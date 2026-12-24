"""Refuses oversized request bodies before they are held in memory or written to disk."""

from fastapi import HTTPException
from fastapi.responses import JSONResponse

from .routers.transcribe import MAX_AUDIO_BYTES

MAX_JSON_BYTES = 10 * 1024 * 1024
# The audio limit itself is enforced by the route; this leaves room for the form around it.
MAX_UPLOAD_BYTES = MAX_AUDIO_BYTES + 1024 * 1024

TOO_LARGE = "The request is too large."


class BodySizeLimitMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        is_upload = scope["path"].startswith(("/api/transcribe", "/api/jobs/transcribe"))
        limit = MAX_UPLOAD_BYTES if is_upload else MAX_JSON_BYTES
        declared = dict(scope["headers"]).get(b"content-length", b"")
        if declared.isdigit() and int(declared) > limit:
            return await JSONResponse({"detail": TOO_LARGE}, 413)(scope, receive, send)

        received = 0

        async def limited_receive():
            # Chunked requests declare no length, so count what actually arrives.
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                raise HTTPException(status_code=413, detail=TOO_LARGE)
            return message

        await self.app(scope, limited_receive, send)
