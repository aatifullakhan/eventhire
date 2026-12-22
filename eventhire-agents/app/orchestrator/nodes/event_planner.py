"""Event Planner agent: turns a free-text intake into a structured first draft."""

from __future__ import annotations

from app.config import get_settings
from app.orchestrator.stand_ins import plan_event_stand_in
from app.orchestrator.state import EventPlanState


async def run(state: EventPlanState) -> dict:
    settings = get_settings()
    description = state.get("description", "")
    guest_count = state.get("guest_count")

    if settings.llm_enabled:
        # Placeholder for the real call: same inputs/outputs as the stand-in,
        # so wiring this in later is a one-function swap, not a graph change.
        # result = await call_llm_planner(description, guest_count, settings)
        result = plan_event_stand_in(description, guest_count)
        used_llm = False  # flip once call_llm_planner above is implemented
    else:
        result = plan_event_stand_in(description, guest_count)
        used_llm = False

    return {
        "event_type": result["event_type"],
        "suggested_roles": result["suggested_roles"],
        "budget_range": result["budget_range"],
        "workflow_state": "PLANNING",
        "task_log": [
            {
                "agent": "event_planner",
                "action": "draft_event_plan",
                "input": {"description": description, "guest_count": guest_count},
                "output": result,
                "used_llm": used_llm,
                "note": None if settings.llm_enabled else "rule-based stand-in (no LLM key configured)",
            }
        ],
    }
