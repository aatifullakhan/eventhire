"""Event Planner agent: turns a free-text intake into a structured first draft."""

from __future__ import annotations

from app.config import get_settings
from app.llm import LLMError, get_llm_provider
from app.orchestrator.stand_ins import plan_event_stand_in
from app.orchestrator.state import EventPlanState

SYSTEM_PROMPT = (
    "You are the Event Planner agent inside EventHire, an event management marketplace. "
    "Given a client's free-text description of an event, extract a structured plan. "
    "You never invent vendor names, prices, or availability -- 'estimated cost' fields must be "
    "clearly rough ranges, not quotes. Keep role names short and generic (e.g. 'Ushers', not a "
    "specific person)."
)

JSON_SCHEMA_HINT = """{
  "event_type": "wedding" | "corporate" | "college" | "other",
  "suggested_roles": ["string", ...],
  "budget_range_low": integer (INR),
  "budget_range_high": integer (INR),
  "vendor_categories": ["venue" | "catering" | "decoration" | "photography" | "sound" | "equipment", ...]
}"""


async def run(state: EventPlanState) -> dict:
    settings = get_settings()
    description = state.get("description", "")
    guest_count = state.get("guest_count")

    used_llm = False
    note: str | None = "rule-based stand-in (no LLM key configured)"
    llm_usage: dict | None = None

    provider = get_llm_provider() if settings.llm_enabled else None
    if provider is not None:
        try:
            task_prompt = (
                f"Event description (from the client, free text): see the untrusted context below.\n"
                f"Guest count given by the client (may be absent): {guest_count if guest_count is not None else 'not specified'}.\n"
                "Produce the structured plan."
            )
            result = await provider.complete_json(
                system_prompt=SYSTEM_PROMPT,
                task_prompt=task_prompt,
                json_schema_hint=JSON_SCHEMA_HINT,
                untrusted_context=description,
            )
            data = result.data
            plan = {
                "event_type": data["event_type"],
                "suggested_roles": list(data["suggested_roles"]),
                "budget_range": (int(data["budget_range_low"]), int(data["budget_range_high"])),
            }
            used_llm = True
            note = None
            llm_usage = {"provider": provider.name, "model": result.model, "usage": result.usage}
        except (LLMError, KeyError, TypeError, ValueError) as exc:
            # Any failure (timeout, bad JSON, missing field) -- fall back to
            # the deterministic stand-in rather than failing the whole run.
            # Never silently claim AI reasoning happened when it didn't.
            plan = plan_event_stand_in(description, guest_count)
            note = f"LLM call failed, used rule-based stand-in ({type(exc).__name__}: {exc})"
    else:
        plan = plan_event_stand_in(description, guest_count)

    task_record = {
        "agent": "event_planner",
        "action": "draft_event_plan",
        "input": {"description": description, "guest_count": guest_count},
        "output": plan,
        "used_llm": used_llm,
        "note": note,
    }
    if llm_usage:
        task_record["output"] = {**plan, "llm_usage": llm_usage}

    return {
        "event_type": plan["event_type"],
        "suggested_roles": plan["suggested_roles"],
        "budget_range": plan["budget_range"],
        "workflow_state": "PLANNING",
        "task_log": [task_record],
    }
