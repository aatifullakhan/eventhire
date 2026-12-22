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
  await dbRun("UPDATE approval_requests SET status = ?, decided_by_user_id = ?, decided_at = now() WHERE id = ?", [
    status,
    req.user!.id,
    approval.id,
  ]);
  await dbRun(
    `INSERT INTO audit_logs (id, actor_type, actor_id, action, entity_type, entity_id, detail)
     VALUES (?, 'user', ?, ?, 'approval_request', ?, ?)`,
    [randomUUID(), req.user!.id, `approval_${status}`, approval.id, JSON.stringify({ actionType: approval.action_type })]
  );

  const resume = approval.agent_run_id ? await resumeAgentRun(approval.agent_run_id, approved) : { ok: false as const };

  const updated = await dbGet("SELECT * FROM approval_requests WHERE id = ?", [approval.id]);
  res.json({ ok: true, approval: serializeApprovalRequest(updated), resume });
});
