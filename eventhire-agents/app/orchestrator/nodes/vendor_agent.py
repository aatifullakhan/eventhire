"""Vendor/Agency agent: sources candidate vendors for the event's categories."""

from __future__ import annotations

from app.config import get_settings
from app.orchestrator.stand_ins import plan_event_stand_in
from app.orchestrator.state import EventPlanState
from app.tools.backend_client import BackendClient


async def run(state: EventPlanState, client: BackendClient) -> dict:
    settings = get_settings()
    description = state.get("description", "")
    city = state.get("city")

    # vendor_categories isn't part of the persisted state (only event_type/
    # suggested_roles/budget_range are), so it's recomputed here from the
    # same heuristic rather than threaded through -- cheap, and keeps the
    # state schema from growing a field only this node needs.
    vendor_categories = plan_event_stand_in(description, state.get("guest_count"))["vendor_categories"]

    candidates: list[dict] = []
    for category in vendor_categories:
        try:
            vendors = await client.list_vendors(category=category, city=city)
        except Exception:
            # Backend route for this may not be reachable in every
            # environment this scaffold runs in yet; degrade gracefully.
            vendors = []
        candidates.extend(vendors[:3])

    return {
        "vendor_candidates": candidates,
        "workflow_state": "VENDOR_SOURCING",
        "task_log": [
            {
                "agent": "vendor_agent",
                "action": "source_vendor_candidates",
                "input": {"city": city, "vendor_categories": vendor_categories},
                "output": {"candidate_count": len(candidates)},
                "used_llm": False,
                "note": None if settings.llm_enabled else "rule-based stand-in (no LLM key configured)",
            }
        ],
    }
