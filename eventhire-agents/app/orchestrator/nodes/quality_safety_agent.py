"""
Quality/Safety agent: final gate before an event moves from EVENT_PREPARATION
to EVENT_EXECUTION. Flags anything that should get a human's eyes, and always adds at
least an "all clear" note so the task log never looks like this step was
skipped.
"""

from __future__ import annotations

from app.config import get_settings
from app.orchestrator.stand_ins import safety_flags_stand_in
from app.orchestrator.state import ApprovalRequest, EventPlanState


async def run(state: EventPlanState) -> dict:
    settings = get_settings()
    event_type = state.get("event_type", "other")
    guest_count = state.get("guest_count")

    flags = safety_flags_stand_in(guest_count, event_type)
    has_real_flag = any("No elevated" not in f for f in flags)

    pending_approvals: list[ApprovalRequest] = []
    if has_real_flag:
        pending_approvals.append(
            {
                "agent": "quality_safety_agent",
                "action_type": "safety_review",
                "summary": "Quality/Safety agent flagged items that need review before the event goes live",
                "financial_impact": None,
                "payload": {"flags": flags},
            }
        )

    return {
        "safety_flags": flags,
        "workflow_state": "EVENT_EXECUTION" if not has_real_flag else "EVENT_PREPARATION",
        "requires_human_approval": state.get("requires_human_approval", False) or has_real_flag,
        "pending_approvals": pending_approvals,
        "task_log": [
            {
                "agent": "quality_safety_agent",
                "action": "run_safety_review",
                "input": {"event_type": event_type, "guest_count": guest_count},
                "output": {"flags": flags},
                "used_llm": False,
                "note": None if settings.llm_enabled else "rule-based stand-in (no LLM key configured)",
            }
        ],
    }
