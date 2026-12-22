"""
Budget agent: breaks the planner's budget range into a line-item estimate
and decides whether the total requires human sign-off before booking.

Per the spec's human-in-the-loop requirement, any step with real financial
impact gets queued as an approval_request rather than auto-executed --
this is the one node in the graph that can set requires_human_approval.
"""

from __future__ import annotations

from app.config import get_settings
from app.orchestrator.stand_ins import budget_breakdown_stand_in, plan_event_stand_in
from app.orchestrator.state import ApprovalRequest, EventPlanState

# Spend above this, in rupees, always goes to a human for approval rather
# than being silently booked -- a deliberately conservative placeholder
# threshold, easy to move to a per-org setting later.
AUTO_APPROVE_CEILING = 200_000


async def run(state: EventPlanState) -> dict:
    settings = get_settings()
    description = state.get("description", "")
    budget_range = state.get("budget_range", (0, 0))
    vendor_categories = plan_event_stand_in(description, state.get("guest_count"))["vendor_categories"]

    breakdown = budget_breakdown_stand_in(budget_range, vendor_categories)
    total = sum(breakdown.values())
    requires_approval = total > AUTO_APPROVE_CEILING

    pending_approvals: list[ApprovalRequest] = []
    if requires_approval:
        pending_approvals.append(
            {
                "agent": "budget_agent",
                "action_type": "budget_commit",
                "summary": f"Proposed total spend of \u20b9{total:,.0f} exceeds the \u20b9{AUTO_APPROVE_CEILING:,.0f} auto-approve ceiling",
                "financial_impact": total,
                "payload": {"breakdown": breakdown},
            }
        )

    return {
        "budget_breakdown": breakdown,
        # PROPOSAL_COMPARISON normally; once a figure needs sign-off, the
        # state itself should say so -- CLIENT_APPROVAL is also what the
        # await_budget_approval pause sits in, for as long as it's paused.
        "workflow_state": "CLIENT_APPROVAL" if requires_approval else "PROPOSAL_COMPARISON",
        "requires_human_approval": requires_approval,
        "pending_approvals": pending_approvals,
        "task_log": [
            {
                "agent": "budget_agent",
                "action": "draft_budget_breakdown",
                "input": {"budget_range": budget_range},
                "output": {"total": total, "requires_approval": requires_approval, "breakdown": breakdown},
                "used_llm": False,
                "note": None if settings.llm_enabled else "rule-based stand-in (no LLM key configured)",
            }
        ],
    }
