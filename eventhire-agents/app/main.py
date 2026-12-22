from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.routes import router as runs_router
from app.checkpointer import get_checkpointer
from app.config import get_settings
from app.orchestrator.graph import compile_graph
from app.tools.backend_client import BackendClient


@asynccontextmanager
async def lifespan(app: FastAPI):
    client = BackendClient()
    async with get_checkpointer() as checkpointer:
        app.state.graph = compile_graph(client, checkpointer)
        app.state.backend_client = client
        try:
            yield
        finally:
            await client.aclose()


app = FastAPI(title="EventHire Agent Service", lifespan=lifespan)
app.include_router(runs_router, prefix="/api/agent", tags=["agent"])


@app.get("/health")
async def health():
    settings = get_settings()
    return {"ok": True, "llmEnabled": settings.llm_enabled}
