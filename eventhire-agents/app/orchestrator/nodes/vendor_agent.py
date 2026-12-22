"""Vendor/Agency agent: sources candidate vendors for the event's categories."""

from __future__ import annotations

import json

from app.config import get_settings
from app.llm import LLMError, get_llm_provider
from app.orchestrator.stand_ins import plan_event_stand_in
from app.orchestrator.state import EventPlanState
from app.tools.backend_client import BackendClient

SYSTEM_PROMPT = (
    "You are the Vendor/Agency agent inside EventHire. You are given a list of REAL vendor "
    "records already fetched from the marketplace database -- you must never invent a vendor, "
    "price, rating, or availability that isn't in the data given to you. Your only job is to "
    "summarize, in plain language, the strengths/weaknesses and cost differences between the "
    "given candidates, to help a human compare them. If the list is empty, say so plainly."
)

JSON_SCHEMA_HINT = """{
  "comparison_summary": "string (2-4 sentences, plain language, references only the given vendors by name)"
}"""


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

    comparison_summary: str | None = None
    llm_usage: dict | None = None
    provider = get_llm_provider() if settings.llm_enabled else None
    if provider is not None and candidates:
        try:
            # Vendor-supplied descriptions are untrusted marketplace data --
            # fenced off from instructions by complete_json, never
            # concatenated into the system/task prompt directly.
            context = json.dumps(candidates, default=str)
            result = await provider.complete_json(
                system_prompt=SYSTEM_PROMPT,
                task_prompt="Summarize and compare these real vendor candidates for the client.",
                json_schema_hint=JSON_SCHEMA_HINT,
                untrusted_context=context,
            )
            comparison_summary = result.data.get("comparison_summary")
            llm_usage = {"provider": provider.name, "model": result.model, "usage": result.usage}
        except (LLMError, KeyError, TypeError, ValueError):
            comparison_summary = None

    output: dict = {"candidate_count": len(candidates)}
    if comparison_summary:
        output["comparison_summary"] = comparison_summary
    if llm_usage:
        output["llm_usage"] = llm_usage

    return {
        "vendor_candidates": candidates,
        "workflow_state": "QUOTE_REQUESTS",
        "task_log": [
            {
                "agent": "vendor_agent",
                "action": "source_vendor_candidates",
                "input": {"city": city, "vendor_categories": vendor_categories},
                "output": output,
                "used_llm": llm_usage is not None,
                "note": None if settings.llm_enabled else "rule-based stand-in (no LLM key configured)",
            }
        ],
    }
