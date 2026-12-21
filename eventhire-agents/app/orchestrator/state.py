"""
Shared state passed between every node in the event-planning graph.

This is intentionally a plain, serializable dict-like structure (a
TypedDict, which LangGraph merges via reducers) rather than a class with
behavior, because it is what gets checkpointed to Postgres between steps
and what a human-in-the-loop approval has to be able to inspect and
resume from.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal, TypedDict

import operator

AgentName = Literal[
    "event_planner",
    "vendor_agent",
    "staffing_agent",
    "budget_agent",
    "operations_agent",
    "quality_safety_agent",
]

# Must match event_workflow_state.state's CHECK constraint in
# backend/src/db.ts EXACTLY -- the Node backend's Postgres table is the
# system of record for this (written back via
# POST /api/agent/events/:requestId/workflow-state, added in Phase 3), and
# a value outside this list is a hard DB error, not a soft mismatch.
#
# NOTE: these names were ported from the Node DDL after Phase 2 originally
# shipped with a different, self-invented vocabulary (INTAKE/
# VENDOR_SOURCING/BUDGET_REVIEW/...) that was never cross-checked against
# the table backend/src/db.ts already defined in Phase 1. This file -- not
# the graph's own node ordering -- was corrected to match. See each node's
# comment for how its stage maps onto Node's names; the mapping is a
# best-effort semantic match, not a re-litigation of the graph's order.
WorkflowState = Literal[
    "INQUIRY",
    "REQUIREMENTS_GATHERING",
    "PLANNING",
    "QUOTE_REQUESTS",
    "PROPOSAL_COMPARISON",
    "CLIENT_APPROVAL",
    "BOOKING",
    "STAFFING",
    "EVENT_PREPARATION",
    "EVENT_EXECUTION",
    "COMPLETION",
    "FEEDBACK_AND_REPORT",
    "CANCELLED",
]


class AgentTaskRecord(TypedDict):
    """One row of what becomes an `agent_tasks` entry once persisted."""

    agent: AgentName
    action: str
    input: dict[str, Any]
    output: dict[str, Any]
    used_llm: bool
    note: str | None


class ApprovalRequest(TypedDict):
    """Mirrors a row the orchestrator will insert into `approval_requests`."""

    agent: AgentName
    action_type: str
    summary: str
    financial_impact: float | None
    payload: dict[str, Any]


class EventPlanState(TypedDict, total=False):
    """
    The LangGraph graph state for one event-planning run.

    `messages`/`task_log`/`pending_approvals` use operator.add as their
    reducer so each node appends to the running history instead of
    clobbering what earlier nodes wrote -- required because LangGraph
    re-merges partial node outputs into the shared state.
    """

    run_id: str
    event_request_id: str | None

    # Raw client intake, as given to POST /api/ai/plan-event today.
    description: str
    guest_count: int | None
    city: str | None
    event_date: str | None
    budget_hint: float | None

    # Filled in by event_planner.
    event_type: str
    suggested_roles: list[str]
    budget_range: tuple[int, int]

    # Filled in by vendor_agent / staffing_agent / budget_agent.
    vendor_candidates: list[dict[str, Any]]
    staffing_plan: list[dict[str, Any]]
    budget_breakdown: dict[str, float]

    # Filled in by operations_agent / quality_safety_agent.
    operations_checklist: list[str]
    safety_flags: list[str]

    workflow_state: WorkflowState
    requires_human_approval: bool
    pending_approvals: Annotated[list[ApprovalRequest], operator.add]
    task_log: Annotated[list[AgentTaskRecord], operator.add]
