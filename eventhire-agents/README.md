# eventhire-agents

The agentic-planning side of EventHire: a FastAPI service that runs a
LangGraph workflow of 6 specialized agents over a client's event intake
(Event Planner, Vendor/Agency, Staffing, Budget, Operations, Quality/Safety),
with human-in-the-loop approval gates and durable, resumable state.

This service never writes to the marketplace's own tables (events, roles,
hires, vendors, ...) directly -- it calls back into the existing Node/Express
backend over HTTP (`app/tools/backend_client.py`), the same way a human staff
member would use the API. It owns only its own LangGraph checkpoint tables,
created automatically on startup in the same Postgres database the Node
backend uses.

## Why rule-based stand-ins

No LLM API key is configured yet (per an explicit product decision -- see
`app/orchestrator/stand_ins.py`), so every agent node runs a deterministic,
rule-based heuristic instead of a real model call. Each node's function has
exactly the shape a real LLM-backed version will have (same inputs, same
output dict, a `used_llm` flag in its task-log entry), so adding a key later
means swapping a function body per node, not restructuring the graph.

## Running locally

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in DATABASE_URL, BACKEND_URL

uvicorn app.main:app --reload --port 8001
```

Requires a reachable Postgres (the same instance the Node backend's
`DATABASE_URL` points at works fine -- this service only adds its own
checkpoint tables to it) and, for the vendor/staffing nodes to return real
candidates, a running `eventhire-backend` at `BACKEND_URL`.

## API

- `POST /api/agent/runs` -- start a new planning run from a free-text intake
  (`description`, `guestCount?`, `city?`, `eventDate?`, `eventRequestId?`).
  Returns the run's id, status, and full state once it either finishes or
  pauses at an approval gate.
- `GET /api/agent/runs/{runId}` -- fetch a run's current status/state.
- `POST /api/agent/runs/{runId}/resume` -- resume a run paused at an
  approval gate (`{"approved": true | false}`). Rejecting marks the run
  `CANCELLED` rather than continuing it.

`status` is one of `running`, `awaiting_approval`, `completed`, `cancelled`.

## Human-in-the-loop

`budget_agent` (spend over a configurable ceiling) and `quality_safety_agent`
(any real safety flag) can each mark a run as requiring approval. When they
do, the graph pauses at a dedicated `await_*` node; LangGraph's Postgres
checkpointer is what makes that pause durable across process restarts --
there's no separate task queue, matching the pragmatic-infrastructure
decision made for this phase (no Celery/Redis; the checkpointer is the
spec's own documented fallback: "Celery and Redis, or an appropriate durable
workflow engine").

A `GET` or `POST .../resume` against a paused run reads it back from exactly
where it left off, by thread id (`run_id` IS the LangGraph thread id).

## What's not wired up yet (tracked separately)

- `backend/src/routes-agent.ts` doesn't exist yet (Phase 3), so
  `BackendClient.create_approval_request` / `record_agent_run_event` will
  404 until then -- the Node backend doesn't yet have a route for the agent
  service to write `approval_requests` rows or ping the live Agent Activity
  feed, even though the tables already exist (`backend/src/db.ts`).
- `list_volunteers`/`list_vendors` call the existing `/api/volunteers` and
  `/api/vendors` routes, but the former requires client/company auth this
  service doesn't have yet -- it degrades gracefully (empty candidate list)
  rather than failing the run, but this needs a real service-to-service auth
  path (likely: the Node backend accepting `X-Agent-Service-Token` as an
  alternative to a user session on routes the agent service calls).
- No real LLM is wired up (see above) -- every agent is its rule-based
  stand-in.
