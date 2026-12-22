import { Router } from "express";
import { randomUUID } from "crypto";
import { dbGet, dbAll, dbRun } from "./db";
import { requireAgentService } from "./agent-auth";
import { notify } from "./notify";

/**
 * Endpoints the Python agent service (eventhire-agents) calls into -- never
 * routes a human session is expected to drive. All protected by a
 * shared-secret token (see agent-auth.ts), not a user session.
 */
export const agentRouter = Router();
agentRouter.use(requireAgentService);

// Must match event_workflow_state.state's CHECK constraint in db.ts
// exactly, and the WorkflowState literal in
// eventhire-agents/app/orchestrator/state.py.
const WORKFLOW_STATES = [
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
] as const;

async function writeAuditLog(
  actorType: "agent" | "system",
  actorId: string | null,
  action: string,
  entityType: string | null,
  entityId: string | null,
  detail: unknown
) {
  await dbRun(
    `INSERT INTO audit_logs (id, actor_type, actor_id, action, entity_type, entity_id, detail)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [randomUUID(), actorType, actorId, action, entityType, entityId, JSON.stringify(detail ?? {})]
  );
}

// Orchestrator paused for a human decision -- persists it as a real
// approval_requests row (and notifies the client) rather than leaving it
// to live only in the Python process's in-memory/checkpointed state.
agentRouter.post("/approvals", async (req, res) => {
  const { eventRequestId, runId, actionType, summary, financialImpact, payload, agent } = req.body as {
    eventRequestId?: string;
    runId?: string;
    actionType?: string;
    summary?: string;
    financialImpact?: number;
    payload?: unknown;
    agent?: string;
  };
  if (!actionType || !summary) return res.status(400).json({ error: "invalid_body" });

  let request: any = null;
  if (eventRequestId) {
    request = await dbGet("SELECT id, client_user_id FROM event_requests WHERE id = ?", [eventRequestId]);
    if (!request) return res.status(404).json({ error: "event_request_not_found" });
  }

  // Idempotency: a retried orchestrator call (network blip, at-least-once
  // delivery from the agent service's best-effort retry logic) for the
  // same run + action type must not create a second pending approval --
  // the human would otherwise see (and could independently decide) two
  // "rows" for what is really one paused decision point.
  if (runId) {
    const existing = await dbGet(
      "SELECT id FROM approval_requests WHERE agent_run_id = ? AND action_type = ? AND status = 'pending'",
      [runId, actionType]
    );
    if (existing) return res.status(200).json({ id: (existing as any).id, deduped: true });
  }

  const id = randomUUID();
  await dbRun(
    `INSERT INTO approval_requests (id, event_request_id, agent_run_id, requested_by_agent, action_type, summary, financial_impact, payload)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      eventRequestId ?? null,
      runId ?? null,
      agent ?? actionType,
      actionType,
      summary,
      financialImpact ?? null,
      JSON.stringify(payload ?? {}),
    ]
  );
  await writeAuditLog("agent", agent ?? null, "approval_requested", "approval_request", id, {
    actionType,
    summary,
    financialImpact,
  });
  if (request) {
    notify(request.client_user_id, "approval_requested", summary, { type: "approval_request", id });
  }
  res.status(201).json({ id });
});

// Best-effort progress ping for the live Agent Activity feed (Phase 4) --
// also the one place agent_runs/agent_tasks rows get written, so the
// orchestrator doesn't need direct DB access of its own.
agentRouter.post("/runs/:runId/events", async (req, res) => {
  const { runId } = req.params;
  const { eventRequestId, status, agent, action, input, output } = req.body as {
    eventRequestId?: string;
    status?: string;
    agent?: string;
    action?: string;
    input?: unknown;
    output?: unknown;
  };

  const existing = await dbGet("SELECT id FROM agent_runs WHERE id = ?", [runId]);
  if (!existing) {
    await dbRun(
      `INSERT INTO agent_runs (id, event_request_id, agent_name, status, input, started_at)
       VALUES (?, ?, ?, ?, ?, now())`,
      [runId, eventRequestId ?? null, agent ?? "orchestrator", status ?? "running", JSON.stringify(input ?? {})]
    );
  } else if (status) {
    const completed = status === "completed" || status === "failed";
    await dbRun(
      `UPDATE agent_runs SET status = ?, completed_at = ${completed ? "now()" : "NULL"} WHERE id = ?`,
      [status, runId]
    );
  }

  if (action) {
    await dbRun(
      `INSERT INTO agent_tasks (id, agent_run_id, tool_name, input, output, status)
       VALUES (?, ?, ?, ?, ?, 'completed')`,
      [randomUUID(), runId, action, JSON.stringify(input ?? {}), JSON.stringify(output ?? {})]
    );
  }

  res.json({ ok: true });
});

// The orchestrator advancing event_workflow_state as its nodes complete.
// Less strictly validated than the spec's full transition table (any
// WORKFLOW_STATES value is accepted in any order) -- the graph itself is
// what enforces sequencing; this just durably records what it decided.
agentRouter.post("/events/:requestId/workflow-state", async (req, res) => {
  const { requestId } = req.params;
  const { toState, reason, agent } = req.body as { toState?: string; reason?: string; agent?: string };

  if (!toState || !(WORKFLOW_STATES as readonly string[]).includes(toState)) {
    return res.status(400).json({ error: "invalid_state", allowed: WORKFLOW_STATES });
  }
  const request = await dbGet("SELECT id FROM event_requests WHERE id = ?", [requestId]);
  if (!request) return res.status(404).json({ error: "event_request_not_found" });

  const current = (await dbGet("SELECT state FROM event_workflow_state WHERE event_request_id = ?", [
    requestId,
  ])) as { state: string } | undefined;

  await dbRun(
    `INSERT INTO event_workflow_state (event_request_id, state, updated_at) VALUES (?, ?, now())
     ON CONFLICT (event_request_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
    [requestId, toState]
  );
  await dbRun(
    `INSERT INTO event_workflow_history (id, event_request_id, from_state, to_state, reason, actor)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [randomUUID(), requestId, current?.state ?? null, toState, reason ?? "", agent ?? "agent"]
  );

  res.json({ ok: true, state: toState });
});
