from __future__ import annotations

from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.orchestrator.runner import snapshot_to_dict

router = APIRouter()


class StartRunRequest(BaseModel):
    description: str = Field(..., max_length=4000)
    guest_count: int | None = Field(None, alias="guestCount", ge=1)
    city: str | None = None
    event_date: str | None = Field(None, alias="eventDate")
    event_request_id: str | None = Field(None, alias="eventRequestId")

    model_config = {"populate_by_name": True}


class ResumeRunRequest(BaseModel):
    approved: bool


@router.post("/runs")
async def start_run(body: StartRunRequest, request: Request):
    graph = request.app.state.graph
    run_id = str(uuid4())
    config = {"configurable": {"thread_id": run_id}}

    initial_state = {
        "run_id": run_id,
        "event_request_id": body.event_request_id,
        "description": body.description,
        "guest_count": body.guest_count,
        "city": body.city,
        "event_date": body.event_date,
        "workflow_state": "INQUIRY",
        "requires_human_approval": False,
        "pending_approvals": [],
        "task_log": [],
    }

    await graph.ainvoke(initial_state, config=config)
    snapshot = await graph.aget_state(config)
    return snapshot_to_dict(run_id, snapshot)


@router.get("/runs/{run_id}")
async def get_run(run_id: str, request: Request):
    graph = request.app.state.graph
    config = {"configurable": {"thread_id": run_id}}
    snapshot = await graph.aget_state(config)
    if not snapshot.values:
        raise HTTPException(status_code=404, detail="run_not_found")
    return snapshot_to_dict(run_id, snapshot)


@router.post("/runs/{run_id}/resume")
async def resume_run(run_id: str, body: ResumeRunRequest, request: Request):
    """
    Resumes a run paused at an await_* node once a human has decided on its
    pending approval_request (the decision itself is recorded by the Node
    backend, which is expected to call this after updating that row -- see
    backend_client.create_approval_request).
    """
    graph = request.app.state.graph
    config = {"configurable": {"thread_id": run_id}}
    snapshot = await graph.aget_state(config)
    if not snapshot.values:
        raise HTTPException(status_code=404, detail="run_not_found")
    if not snapshot.next:
        raise HTTPException(status_code=409, detail="run_not_paused")

    if not body.approved:
        await graph.aupdate_state(config, {"workflow_state": "CANCELLED"})
        snapshot = await graph.aget_state(config)
        return snapshot_to_dict(run_id, snapshot)

    await graph.ainvoke(None, config=config)
    snapshot = await graph.aget_state(config)
    return snapshot_to_dict(run_id, snapshot)
