"""
LangGraph's own Postgres-backed checkpointer -- this is what stands in for
Celery/Redis in the spec: every graph step's state is durably persisted
here, so a paused (awaiting-approval) or crashed run can always be
resumed from its last checkpoint by thread_id, without a separate task
queue or worker process. Runs in the same Postgres instance as the Node
backend's tables (different tables, created by AsyncPostgresSaver.setup()
the same way migrate() creates the Node backend's tables), but is never
read or written by Node code directly.
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

from app.config import get_settings


@asynccontextmanager
async def get_checkpointer():
    settings = get_settings()
    async with AsyncPostgresSaver.from_conn_string(settings.database_url) as saver:
        await saver.setup()
        yield saver
