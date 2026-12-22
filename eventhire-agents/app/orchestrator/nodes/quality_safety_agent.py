"""
Quality/Safety agent: final gate before an event moves from EVENT_PREPARATION
to EVENT_EXECUTION. Flags anything that should get a human's eyes, and always adds at
least an "all clear" note so the task log never looks like this step was
skipped.

The deterministic `safety_flags_stand_in` check always runs and is always
authoritative for whether human approval is required -- an LLM, when
configured, only ever *adds* extra advisory flags on top of it. It can
never suppress a deterministic flag and can never, by itself, decide the
event is safe to proceed (Section 12: "Keep safety-critical decisions
under human supervision").
"""

from __future__ import annotations

from app.config import get_settings
from app.llm import LLMError, get_llm_provider
from app.orchestrator.stand_ins import safety_flags_stand_in
from app.orchestrator.state import ApprovalRequest, EventPlanState

SYSTEM_PROMPT = (
    "You are the Quality/Safety agent inside EventHire, an event management marketplace. "
    "You review a structured event plan for additional operational or safety risks that a "
    "simple rule-based checklist might miss -- e.g. unusual combinations of venue type, guest "
    "count, timing, or staffing gaps. You do not have access to real vendor or venue data beyond "
    "what's given to you; never assert a specific vendor or venue is unsafe unless the given data "
    "says so. If you see nothing beyond the deterministic checklist, return an empty flags list."
)

JSON_SCHEMA_HINT = """{
  "additional_flags": ["string", ...]
}"""


async def run(state: EventPlanState) -> dict:
    settings = get_settings()
    event_type = state.get("event_type", "other")
    guest_count = state.get("guest_count")

    flags = safety_flags_stand_in(guest_count, event_type)
    llm_usage: dict | None = None

    provider = get_llm_provider() if settings.llm_enabled else None
    if provider is not None:
        try:
            context = (
                f"event_type: {event_type}\nguest_count: {guest_count}\n"
                f"suggested_roles: {state.get('suggested_roles')}\n"
                f"staffing_plan: {state.get('staffing_plan')}\n"
                f"operations_checklist: {state.get('operations_checklist')}"
            )
            result = await provider.complete_json(
                system_prompt=SYSTEM_PROMPT,
                task_prompt="Review this event plan for additional risks beyond the standard checklist.",
                json_schema_hint=JSON_SCHEMA_HINT,
                untrusted_context=context,
            )
            extra = [f for f in result.data.get("additional_flags", []) if isinstance(f, str) and f.strip()]
            if extra:
                flags = flags + [f"(AI-identified) {f}" for f in extra]
            llm_usage = {"provider": provider.name, "model": result.model, "usage": result.usage}
        except (LLMError, KeyError, TypeError, ValueError):
            # Advisory-only: a failed LLM call just means no extra flags,
            # never a reason to fail the run or drop the deterministic ones.
            pass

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

    output: dict = {"flags": flags}
    if llm_usage:
        output["llm_usage"] = llm_usage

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
                "output": output,
                "used_llm": llm_usage is not None,
                "note": None if settings.llm_enabled else "rule-based stand-in (no LLM key configured)",
            }
        ],
    }
