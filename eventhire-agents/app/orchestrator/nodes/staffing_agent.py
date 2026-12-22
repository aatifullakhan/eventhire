"""Staffing agent: turns suggested roles into a headcount plan and candidate shortlist."""

from __future__ import annotations

from app.config import get_settings
from app.orchestrator.stand_ins import staffing_plan_stand_in
from app.orchestrator.state import EventPlanState
from app.tools.backend_client import BackendClient


async def run(state: EventPlanState, client: BackendClient) -> dict:
    settings = get_settings()
    suggested_roles = state.get("suggested_roles", [])
    guest_count = state.get("guest_count")
    city = state.get("city")

    plan = staffing_plan_stand_in(suggested_roles, guest_count)

    try:
        candidates = await client.list_volunteers(city=city)
    except Exception:
        candidates = []
    candidate_ids = [c.get("id") for c in candidates[:10]]

    for role in plan:
        role["candidate_ids"] = candidate_ids[: role["count_needed"]]

    return {
        "staffing_plan": plan,
        "workflow_state": "STAFFING",
        "task_log": [
            {
                "agent": "staffing_agent",
                "action": "draft_staffing_plan",
                "input": {"suggested_roles": suggested_roles, "guest_count": guest_count},
                "output": {"roles_planned": len(plan), "candidates_considered": len(candidates)},
                "used_llm": False,
                "note": None if settings.llm_enabled else "rule-based stand-in (no LLM key configured)",
            }
        ],
    }
