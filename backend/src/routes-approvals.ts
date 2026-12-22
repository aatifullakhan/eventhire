import { Router } from "express";
import { randomUUID } from "crypto";
import { dbGet, dbAll, dbRun } from "./db";
import { requireAuth, requireRole, AuthedRequest } from "./auth";

export const approvalsRouter = Router();

const AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL || "http://localhost:8001";

async function userCanAccessRequest(userId: string, requestId: string): Promise<boolean> {
  const request = (await dbGet("SELECT client_user_id FROM event_requests WHERE id = ?", [requestId])) as
    | { client_user_id: string }
    | undefined;
  if (!request) return false;
  if (request.client_user_id === userId) return true;
  const acceptedBid = await dbGet(
    "SELECT id FROM bids WHERE request_id = ? AND company_user_id = ? AND status = 'accepted'",
    [requestId, userId]
  );
  return !!acceptedBid;
}

function serializeApprovalRequest(a: any) {
  return {
    id: a.id,
    eventRequestId: a.event_request_id,
    requestedByAgent: a.requested_by_agent,
    actionType: a.action_type,
    summary: a.summary,
    financialImpact: a.financial_impact,
    payload: typeof a.payload === "string" ? JSON.parse(a.payload || "{}") : a.payload ?? {},
    status: a.status,
    decidedByUserId: a.decided_by_user_id,
    decidedAt: a.decided_at,
    createdAt: a.created_at,
  };
}

/**
 * Tells the Python agent service a paused run was decided on. Best-effort:
 * if the agent service is unreachable, the approval decision itself still
 * sticks (written above) -- the run just stays paused until a retry or a
 * manual nudge, rather than the human's decision being lost.
 */
async function resumeAgentRun(runId: string, approved: boolean): Promise<{ ok: boolean; status?: string; error?: string }> {
  try {
    const resp = await fetch(`${AGENT_SERVICE_URL}/api/agent/runs/${runId}/resume`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approved }),
    });
    if (!resp.ok) return { ok: false, error: `agent_service_http_${resp.status}` };
    const data = (await resp.json()) as { status?: string };
    return { ok: true, status: data.status };
  } catch {
    return { ok: false, error: "agent_service_unreachable" };
  }
}

// Every approval request relevant to the current user: either the request
// is theirs (client) or they're the company awarded it (accepted bid).
approvalsRouter.get("/approvals/mine", requireAuth, requireRole("client", "company"), async (req: AuthedRequest, res) => {
  const rows = (await dbAll(
    `SELECT ar.* FROM approval_requests ar
     JOIN event_requests er ON er.id = ar.event_request_id
     WHERE er.client_user_id = ?
        OR EXISTS (SELECT 1 FROM bids b WHERE b.request_id = er.id AND b.company_user_id = ? AND b.status = 'accepted')
     ORDER BY ar.created_at DESC`,
    [req.user!.id, req.user!.id]
  )) as any[];
  res.json(rows.map(serializeApprovalRequest));
});

approvalsRouter.get("/requests/:id/workflow", requireAuth, async (req: AuthedRequest, res) => {
  const requestId = String(req.params.id);
  const canAccess = await userCanAccessRequest(req.user!.id, requestId);
  if (!canAccess) return res.status(403).json({ error: "forbidden" });

  const state = (await dbGet("SELECT * FROM event_workflow_state WHERE event_request_id = ?", [
    requestId,
  ])) as { state: string; updated_at: string } | undefined;
  const history = (await dbAll(
    "SELECT * FROM event_workflow_history WHERE event_request_id = ? ORDER BY created_at",
    [requestId]
  )) as any[];

  res.json({
    state: state?.state ?? null,
    updatedAt: state?.updated_at ?? null,
    history: history.map((h) => ({
      id: h.id,
      fromState: h.from_state,
      toState: h.to_state,
      reason: h.reason,
      actor: h.actor,
      createdAt: h.created_at,
    })),
  });
});

approvalsRouter.post("/approvals/:id/decide", requireAuth, requireRole("client", "company"), async (req: AuthedRequest, res) => {
  const approval = (await dbGet("SELECT * FROM approval_requests WHERE id = ?", [req.params.id])) as any;
  if (!approval) return res.status(404).json({ error: "approval_not_found" });
  if (approval.status !== "pending") return res.status(409).json({ error: "already_decided" });
  if (approval.event_request_id) {
    const canAccess = await userCanAccessRequest(req.user!.id, approval.event_request_id);
    if (!canAccess) return res.status(403).json({ error: "forbidden" });
  }

  const { approved } = req.body as { approved?: unknown };
  if (typeof approved !== "boolean") return res.status(400).json({ error: "invalid_body" });

  const status = approved ? "approved" : "rejected";
  // Conditional on status = 'pending' (not just the id) to close a
  // check-then-act race: two concurrent /decide calls (double-click, retry,
  // or two reviewers) could otherwise both pass the `approval.status !==
  // "pending"` check above before either UPDATE runs, and both would then
  // proceed to call resumeAgentRun -- resuming the same paused LangGraph
  // run twice. Only the request whose UPDATE actually changes a row (the
  // first one) continues; a loser gets changes === 0 and a clean 409,
  // identical to the "already decided" response above.
  const { changes } = await dbRun(
    "UPDATE approval_requests SET status = ?, decided_by_user_id = ?, decided_at = now() WHERE id = ? AND status = 'pending'",
    [status, req.user!.id, approval.id]
  );
  if (changes === 0) {
    return res.status(409).json({ error: "already_decided" });
  }
  await dbRun(
    `INSERT INTO audit_logs (id, actor_type, actor_id, action, entity_type, entity_id, detail)
     VALUES (?, 'user', ?, ?, 'approval_request', ?, ?)`,
    [randomUUID(), req.user!.id, `approval_${status}`, approval.id, JSON.stringify({ actionType: approval.action_type })]
  );

  const resume = approval.agent_run_id ? await resumeAgentRun(approval.agent_run_id, approved) : { ok: false as const };

  const updated = await dbGet("SELECT * FROM approval_requests WHERE id = ?", [approval.id]);
  res.json({ ok: true, approval: serializeApprovalRequest(updated), resume });
});

// Starts (or re-starts) an agentic planning run for one of the client's own
// requests. A thin proxy to the Python agent service -- the frontend only
// ever talks to this one origin, never the agent service directly, which
// keeps auth and CORS in one place.
approvalsRouter.post("/requests/:id/plan", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  const request = (await dbGet("SELECT * FROM event_requests WHERE id = ?", [req.params.id])) as any;
  if (!request) return res.status(404).json({ error: "request_not_found" });
  if (request.client_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });

  const description =
    request.details && request.details.trim().length > 0
      ? request.details
      : `${request.event_type} for ${request.guest_count ?? "an unspecified number of"} guests in ${request.city}`;

  try {
    const resp = await fetch(`${AGENT_SERVICE_URL}/api/agent/runs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description,
        guestCount: request.guest_count,
        city: request.city,
        eventDate: request.preferred_date,
        eventRequestId: request.id,
      }),
    });
    if (!resp.ok) return res.status(502).json({ error: "agent_service_error", status: resp.status });
    const data = await resp.json();
    res.json(data);
  } catch {
    res.status(503).json({ error: "agent_service_unreachable" });
  }
});

function serializeAgentTask(t: any) {
  return {
    id: t.id,
    toolName: t.tool_name,
    input: typeof t.input === "string" ? JSON.parse(t.input || "{}") : t.input ?? {},
    output: t.output ? (typeof t.output === "string" ? JSON.parse(t.output) : t.output) : null,
    status: t.status,
    createdAt: t.created_at,
  };
}

// Agent Activity feed: every run (and its tasks) tied to a request, for
// whoever can see that request (client, or the company awarded it).
approvalsRouter.get("/requests/:id/agent-runs", requireAuth, async (req: AuthedRequest, res) => {
  const requestId = String(req.params.id);
  const canAccess = await userCanAccessRequest(req.user!.id, requestId);
  if (!canAccess) return res.status(403).json({ error: "forbidden" });

  const runs = (await dbAll("SELECT * FROM agent_runs WHERE event_request_id = ? ORDER BY created_at", [
    requestId,
  ])) as any[];

  const tasksByRun = new Map<string, any[]>();
  if (runs.length > 0) {
    const placeholders = runs.map(() => "?").join(",");
    const tasks = (await dbAll(
      `SELECT * FROM agent_tasks WHERE agent_run_id IN (${placeholders}) ORDER BY created_at`,
      runs.map((r) => r.id)
    )) as any[];
    for (const task of tasks) {
      const list = tasksByRun.get(task.agent_run_id) ?? [];
      list.push(task);
      tasksByRun.set(task.agent_run_id, list);
    }
  }

  res.json(
    runs.map((r) => ({
      id: r.id,
      status: r.status,
      agentName: r.agent_name,
      startedAt: r.started_at,
      completedAt: r.completed_at,
      createdAt: r.created_at,
      tasks: (tasksByRun.get(r.id) ?? []).map(serializeAgentTask),
    }))
  );
});
