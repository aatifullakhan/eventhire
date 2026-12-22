"""
Typed HTTP client the agent nodes use to act on the real marketplace --
posting event requests, pulling vendor/volunteer candidates, writing
approval requests, etc.

Deliberate design choice: agent nodes never touch Postgres tables owned by
the Node backend (users, events, roles, vendors, ...) directly, even
though both services share one database. All of that stays behind the
existing Express routes, which already own auth, validation and
notifications -- re-implementing that in Python would mean two sources of
truth for the same business rules. The only Postgres this service owns
directly is its own LangGraph checkpoint tables (see app/checkpointer.py).

Every call carries the shared-secret header the Node backend checks
against AGENT_SERVICE_TOKEN (backend/src/agent-auth.ts).
"""

from __future__ import annotations

from typing import Any

import httpx

from app.config import get_settings


class BackendClient:
    def __init__(self) -> None:
        settings = get_settings()
        self._base_url = settings.backend_url.rstrip("/")
        self._client = httpx.AsyncClient(
            base_url=self._base_url,
            headers={"X-Agent-Service-Token": settings.agent_service_token},
            timeout=15.0,
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    async def get(self, path: str, **kwargs: Any) -> httpx.Response:
        return await self._client.get(path, **kwargs)

    async def post(self, path: str, json: dict[str, Any] | None = None) -> httpx.Response:
        return await self._client.post(path, json=json)

    # --- Convenience wrappers for the calls nodes actually need -----------

    async def list_volunteers(self, city: str | None = None, skill: str | None = None) -> list[dict[str, Any]]:
        params = {k: v for k, v in {"city": city, "skill": skill}.items() if v}
        resp = await self.get("/api/volunteers", params=params)
        resp.raise_for_status()
        return resp.json().get("items", [])

    async def list_vendors(self, category: str | None = None, city: str | None = None) -> list[dict[str, Any]]:
        params = {k: v for k, v in {"category": category, "city": city}.items() if v}
        resp = await self.get("/api/vendors", params=params)
        resp.raise_for_status()
        return resp.json().get("items", [])

    async def create_approval_request(
        self,
        run_id: str,
        agent: str,
        event_request_id: str | None,
        action_type: str,
        summary: str,
        financial_impact: float | None,
        payload: dict[str, Any],
    ) -> dict[str, Any] | None:
        """
        Persists a paused run's approval request as a real
        `approval_requests` row via POST /api/agent/approvals, with
        `run_id` stored on it (approval_requests.agent_run_id) so a human
        decision can resume the right LangGraph run later. Best-effort: if
        the Node backend is unreachable, the run still has the approval in
        its own checkpointed state (returned to whoever is polling it) --
        it just won't be visible to a human via the Node API until this
        call (or a retry of it) succeeds.
        """
        try:
            resp = await self.post(
                "/api/agent/approvals",
                json={
                    "runId": run_id,
                    "agent": agent,
                    "eventRequestId": event_request_id,
                    "actionType": action_type,
                    "summary": summary,
                    "financialImpact": financial_impact,
                    "payload": payload,
                },
            )
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPError:
            return None

    async def record_agent_run_event(self, run_id: str, event: dict[str, Any]) -> None:
        """Best-effort progress ping for the live Agent Activity feed (Phase 4)."""
        try:
            await self.post(f"/api/agent/runs/{run_id}/events", json=event)
        except httpx.HTTPError:
            # Non-fatal: the orchestrator's own Postgres checkpoint is the
            # durable record; this is only for the UI's live feed.
            pass

    async def write_workflow_state(self, event_request_id: str, to_state: str, agent: str, reason: str = "") -> None:
        """
        Advances event_workflow_state (and appends an event_workflow_history
        row) for a real event_request. Best-effort for the same reason as
        record_agent_run_event -- the graph's own checkpointed
        `workflow_state` field is what every node actually reads and
        branches on; this call only keeps Node's copy, which a human views,
        in step with it.
        """
        try:
            resp = await self.post(
                f"/api/agent/events/{event_request_id}/workflow-state",
                json={"toState": to_state, "agent": agent, "reason": reason},
            )
            resp.raise_for_status()
        except httpx.HTTPError:
            pass
