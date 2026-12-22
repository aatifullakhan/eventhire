"""Operations agent: produces the day-of-event readiness checklist."""

from __future__ import annotations

from app.config import get_settings
from app.orchestrator.stand_ins import operations_checklist_stand_in
from app.orchestrator.state import EventPlanState


async def run(state: EventPlanState) -> dict:
    settings = get_settings()
    event_type = state.get("event_type", "other")
    event_date = state.get("event_date")

    checklist = operations_checklist_stand_in(event_type, event_date)

    return {
        "operations_checklist": checklist,
        # Node's own BOOKING state isn't set by this graph -- that's the
        # existing bid-award flow's concern, which normally runs before an
        # agent-assisted plan reaches this point. EVENT_PREPARATION is the
        # closest match to "operations checklist drafted".
        "workflow_state": "EVENT_PREPARATION",
        "task_log": [
            {
                "agent": "operations_agent",
                "action": "draft_operations_checklist",
                "input": {"event_type": event_type, "event_date": event_date},
                "output": {"item_count": len(checklist)},
                "used_llm": False,
                "note": None if settings.llm_enabled else "rule-based stand-in (no LLM key configured)",
            }
        ],
    }
