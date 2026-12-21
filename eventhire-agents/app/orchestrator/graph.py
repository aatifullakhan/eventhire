"""
The event-planning LangGraph: event_planner -> vendor_agent -> staffing_agent
-> budget_agent -> [await_budget_approval?] -> operations_agent ->
quality_safety_agent -> [await_safety_approval?] -> END.

Human-in-the-loop: budget_agent and quality_safety_agent can each set
`requires_human_approval` in the state. When they do, the graph routes to
a no-op "await_*" node and the compiled graph's `interrupt_after` pauses
execution there -- the run sits checkpointed in Postgres until a human
approves or rejects the pending approval_request (via the Node backend,
once backend/src/routes-agent.ts exists in Phase 3), at which point
re-invoking the graph with the same thread_id resumes it from exactly
that point. No Celery/Redis task queue needed for this: LangGraph's own
checkpointer is the durable "job state" store, per the spec's own fallback
("Celery and Redis, or an appropriate durable workflow engine").

Important implementation detail: `interrupt_after` pauses execution
*before the next node runs*, so an await_* node whose only successor is
END gives the engine nothing to pause before -- running the await node
and finishing the graph become indistinguishable, and the interrupt is
silently skipped. `finalize` exists solely so `await_safety_approval`
always has a real node after it to pause in front of.
"""

from __future__ import annotations

import functools
from typing import Any

from langgraph.graph import END, StateGraph

from app.orchestrator import nodes
from app.orchestrator.state import EventPlanState
from app.tools.backend_client import BackendClient


async def _await_approval_noop(state: EventPlanState) -> dict:
    # Nothing to compute -- this node exists purely as an interrupt point.
    # Its presence in the checkpointed state is what lets a human approval
    # resume the run exactly where it paused.
    return {}


async def _finalize(state: EventPlanState) -> dict:
    # Real (if trivial) node so await_safety_approval always has a genuine
    # successor to pause in front of -- see module docstring.
    return {"workflow_state": "EVENT_EXECUTION"}


def _route_after_budget(state: EventPlanState) -> str:
    return "await_budget_approval" if state.get("requires_human_approval") else "operations_agent"


def _route_after_safety(state: EventPlanState) -> str:
    # quality_safety_agent only adds a *new* pending_approvals entry when it
    # found a fresh flag; requires_human_approval may already be True from
    # the budget step, so check the task log's own output instead of the
    # (possibly stale) top-level flag.
    last_task = state.get("task_log", [])[-1] if state.get("task_log") else None
    flagged = bool(last_task and last_task["agent"] == "quality_safety_agent" and last_task["output"].get("flags"))
    has_real_flag = flagged and any("No elevated" not in f for f in last_task["output"]["flags"])
    return "await_safety_approval" if has_real_flag else "finalize"


def build_graph(client: BackendClient):
    graph = StateGraph(EventPlanState)

    graph.add_node("event_planner", nodes.event_planner.run)
    graph.add_node("vendor_agent", functools.partial(nodes.vendor_agent.run, client=client))
    graph.add_node("staffing_agent", functools.partial(nodes.staffing_agent.run, client=client))
    graph.add_node("budget_agent", nodes.budget_agent.run)
    graph.add_node("await_budget_approval", _await_approval_noop)
    graph.add_node("operations_agent", nodes.operations_agent.run)
    graph.add_node("quality_safety_agent", nodes.quality_safety_agent.run)
    graph.add_node("await_safety_approval", _await_approval_noop)
    graph.add_node("finalize", _finalize)

    graph.set_entry_point("event_planner")
    graph.add_edge("event_planner", "vendor_agent")
    graph.add_edge("vendor_agent", "staffing_agent")
    graph.add_edge("staffing_agent", "budget_agent")
    graph.add_conditional_edges("budget_agent", _route_after_budget, ["await_budget_approval", "operations_agent"])
    graph.add_edge("await_budget_approval", "operations_agent")
    graph.add_edge("operations_agent", "quality_safety_agent")
    graph.add_conditional_edges("quality_safety_agent", _route_after_safety, ["await_safety_approval", "finalize"])
    graph.add_edge("await_safety_approval", "finalize")
    graph.add_edge("finalize", END)

    return graph


def compile_graph(client: BackendClient, checkpointer: Any):
    graph = build_graph(client)
    return graph.compile(
        checkpointer=checkpointer,
        interrupt_after=["await_budget_approval", "await_safety_approval"],
    )
