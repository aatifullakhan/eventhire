"""
Vercel's Python runtime looks for an ASGI/WSGI `app` object in files under
api/. This just re-exports the real FastAPI app so `vercel.json`'s catch-all
rewrite (mirroring the Node backend's own api/[...path].ts pattern) can
route every request here.
"""

from app.main import app  # noqa: F401
