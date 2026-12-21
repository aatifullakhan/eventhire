"""
Thin wrapper around the compiled graph that turns a LangGraph StateSnapshot
into the plain status shape the FastAPI routes (and eventually the Node
backend's Agent Activity feed) want, without leaking LangGraph's own types
across the process boundary.
"""

from __future__ import annotations

from typing import Any, Literal

RunStatus = Literal["running", "awaiting_approval", "completed", "cancelled"]


def status_from_snapshot(snapshot: Any) -> RunStatus:
    """
    `snapshot.next` names the node(s) that will run on the *next* ainvoke
    call -- when interrupt_after fires on an await_* node, that node has
    already finished, so `next` names whatever comes *after* it (e.g.
    "operations_agent"), not the await node itself. The reliable signal
    that a run is sitting at a human-approval gate is therefore the state
    flag the budget/safety nodes set, combined with the run not yet being
    finished.
    """
    if snapshot.values.get("workflow_state") == "CANCELLED":
        return "cancelled"
    if not snapshot.next:
        return "completed"
    if snapshot.values.get("requires_human_approval"):
        return "awaiting_approval"
    return "running"


def snapshot_to_dict(run_id: str, snapshot: Any) -> dict:
    return {
        "runId": run_id,
        "status": status_from_snapshot(snapshot),
        "pausedAt": list(snapshot.next) or None,
        "state": dict(snapshot.values),
    }
