"""
Rule-based stand-ins for every agent node, used until an LLM API key is
configured (Settings.llm_enabled). Ported from the same heuristics already
live in backend/src/routes-v2.ts's `/ai/plan-event` endpoint, so the two
don't disagree with each other while both exist.

Each function here has the exact shape an LLM-backed version will have
later: it takes the relevant slice of state and returns a plain dict to
merge back in, plus an `AgentTaskRecord`-shaped breadcrumb for the task
log. Swapping in a real model is meant to be a matter of replacing a
function body, not restructuring the graph.
"""

from __future__ import annotations

import re
from typing import Any

EVENT_PLAYBOOKS: dict[str, dict[str, Any]] = {
    "wedding": {
        "roles": ["Ushers", "Registration desk", "Photographer assist", "Decor crew", "Catering staff"],
        "per_guest_budget": 1800,
        "base_budget": 150_000,
        "vendor_categories": ["venue", "catering", "decoration", "photography"],
    },
    "corporate": {
        "roles": ["Registration desk", "AV technician", "Ushers", "Hospitality staff"],
        "per_guest_budget": 900,
        "base_budget": 60_000,
        "vendor_categories": ["venue", "catering", "sound", "equipment"],
    },
    "college": {
        "roles": ["Volunteers", "Stage crew", "Registration desk", "Security liaison"],
        "per_guest_budget": 400,
        "base_budget": 25_000,
        "vendor_categories": ["sound", "equipment"],
    },
    "other": {
        "roles": ["Event staff", "Registration desk", "Ushers"],
        "per_guest_budget": 600,
        "base_budget": 40_000,
        "vendor_categories": ["venue", "catering"],
    },
}


def detect_event_type(text: str) -> str:
    t = text.lower()
    if re.search(r"wedding|marriage|sangeet|reception", t):
        return "wedding"
    if re.search(r"corporate|conference|offsite|product launch|seminar", t):
        return "corporate"
    if re.search(r"college|fest|campus|university", t):
        return "college"
    return "other"


def plan_event_stand_in(description: str, guest_count: int | None) -> dict[str, Any]:
    event_type = detect_event_type(description)
    playbook = EVENT_PLAYBOOKS[event_type]
    guests = guest_count or 100
    low = round((playbook["base_budget"] + playbook["per_guest_budget"] * guests * 0.8) / 1000) * 1000
    high = round((playbook["base_budget"] + playbook["per_guest_budget"] * guests * 1.3) / 1000) * 1000
    return {
        "event_type": event_type,
        "suggested_roles": playbook["roles"],
        "budget_range": (int(low), int(high)),
        "vendor_categories": playbook["vendor_categories"],
    }


def staffing_plan_stand_in(suggested_roles: list[str], guest_count: int | None) -> list[dict[str, Any]]:
    """
    Naive headcount heuristic: one staff member per ~40 guests per role,
    minimum 2. A real model would reason about role type, shift length and
    venue layout; this just produces a plausible starting shortlist for a
    human to edit, matching the "rule-based first draft" framing already
    used in the Node endpoint.
    """
    guests = guest_count or 100
    per_role = max(2, round(guests / 40))
    return [{"role": role, "count_needed": per_role} for role in suggested_roles]


def budget_breakdown_stand_in(budget_range: tuple[int, int], vendor_categories: list[str]) -> dict[str, float]:
    midpoint = (budget_range[0] + budget_range[1]) / 2
    staffing_share = 0.35
    vendor_share = 0.55
    contingency_share = 0.10
    per_vendor_category = (midpoint * vendor_share) / max(1, len(vendor_categories))
    breakdown = {"staffing": round(midpoint * staffing_share), "contingency": round(midpoint * contingency_share)}
    for category in vendor_categories:
        breakdown[f"vendor:{category}"] = round(per_vendor_category)
    return breakdown


def operations_checklist_stand_in(event_type: str, event_date: str | None) -> list[str]:
    checklist = [
        "Confirm venue access and load-in time with all vendors",
        "Share staff roster and shift times 48 hours before the event",
        "Verify all hired staff have completed ID verification",
        "Confirm payment milestones are funded before vendor booking",
    ]
    if event_type == "wedding":
        checklist.append("Walk through the ceremony-to-reception transition with the decor and catering leads")
    if event_type == "corporate":
        checklist.append("Test AV and registration-desk check-in flow the morning of the event")
    return checklist


def safety_flags_stand_in(guest_count: int | None, event_type: str) -> list[str]:
    flags: list[str] = []
    guests = guest_count or 0
    if guests > 300:
        flags.append("Large gathering (300+ guests) -- confirm local permit and crowd-safety requirements")
    if event_type == "wedding" and guests > 150:
        flags.append("Confirm fire-exit access is not blocked by decor installations")
    if not flags:
        flags.append("No elevated safety concerns detected from the intake description")
    return flags
