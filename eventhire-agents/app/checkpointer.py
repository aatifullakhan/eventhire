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

import psycopg
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

from app.config import get_settings

# Same reasoning as the Node backend's enableRowLevelSecurity() in db.ts:
# this service's own connection (DATABASE_URL, same Supabase project) is
# expected to authenticate as a role with BYPASSRLS, so this has no effect
# on this service's own checkpoint reads/writes -- it only closes the same
# PostgREST-over-anon-key hole for whatever tables AsyncPostgresSaver.setup()
# created. Table names/count aren't part of langgraph-checkpoint-postgres's
# public contract and have changed across versions, so this discovers them
# from information_schema rather than hardcoding names -- safe to re-run,
# and a no-op if the library ever stops using a "checkpoint*" prefix (in
# which case there's simply nothing to enable here yet).
async def _enable_row_level_security(conn_string: str) -> None:
    async with await psycopg.AsyncConnection.connect(conn_string) as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT table_name FROM information_schema.tables "
                "WHERE table_schema = 'public' AND table_name LIKE 'checkpoint%'"
            )
            rows = await cur.fetchall()
        for (table_name,) in rows:
            await conn.execute(f'ALTER TABLE "{table_name}" ENABLE ROW LEVEL SECURITY')


@asynccontextmanager
async def get_checkpointer():
    settings = get_settings()
    async with AsyncPostgresSaver.from_conn_string(settings.database_url) as saver:
        await saver.setup()
        await _enable_row_level_security(settings.database_url)
        yield saver
