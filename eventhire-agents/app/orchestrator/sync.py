"""
Pushes what a graph step just produced out to the Node backend: new
task-log entries become `agent_tasks` rows (via the run's own
`agent_runs` row, upserted on first contact), new pending approvals
become real `approval_requests` rows a human can actually see and act on,
and a changed `workflow_state` gets written to event_workflow_state (with
an event_workflow_history row) when the run is tied to a real
event_request_id.

All of this is best-effort (BackendClient already swallows HTTP errors
for these calls) -- a Node outage doesn't fail the graph step itself,
since the LangGraph checkpoint is still the durable record of what
happened; it just means the human-visible side (approvals list, activity
feed, workflow view) lags until the next successful call.
"""

from __future__ import annotations

from typing import Any

from app.orchestrator.runner import status_from_snapshot
from app.tools.backend_client import BackendClient


async def sync_new_progress(
    client: BackendClient,
    run_id: str,
    event_request_id: str | None,
    before_task_count: int,
    before_approval_count: int,
    before_workflow_state: str | None,
    snapshot: Any,
) -> None:
    state = snapshot.values
    new_tasks = state.get("task_log", [])[before_task_count:]

    for task in new_tasks:
        # agent_tasks has no column of its own for "which named agent did
        # this" -- only tool_name/input/output -- so fold it into the
        # action string rather than a separate field the Node route
        # would otherwise (mis)use to set agent_runs.agent_name.
        await client.record_agent_run_event(
            run_id,
            {
                "eventRequestId": event_request_id,
                "action": f"{task['agent']}.{task['action']}",
                "input": task["input"],
                "output": task["output"],
            },
        )

    for approval in state.get("pending_approvals", [])[before_approval_count:]:
        await client.create_approval_request(
            run_id=run_id,
            agent=approval["agent"],
            event_request_id=event_request_id,
            action_type=approval["action_type"],
            summary=approval["summary"],
            financial_impact=approval["financial_impact"],
            payload=approval["payload"],
        )

    # One extra ping with no `action`/no new approval, purely to keep the
    # run's own agent_runs.status in step -- separate from the per-task
    # events above so it doesn't get misread as "one more task ran".
    await client.record_agent_run_event(
        run_id,
        {"eventRequestId": event_request_id, "status": status_from_snapshot(snapshot)},
    )

    current_workflow_state = state.get("workflow_state")
    if event_request_id and current_workflow_state and current_workflow_state != before_workflow_state:
        last_agent = new_tasks[-1]["agent"] if new_tasks else "orchestrator"
        await client.write_workflow_state(event_request_id, current_workflow_state, agent=last_agent)
