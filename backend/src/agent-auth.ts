import { Request, Response, NextFunction } from "express";

// A shared-secret gate for the Python agent service, same convention as
// admin.ts's ADMIN_KEY. Must match AGENT_SERVICE_TOKEN in the agent
// service's own env vars (eventhire-agents/.env.example).
const AGENT_SERVICE_TOKEN = process.env.AGENT_SERVICE_TOKEN || "dev-agent-service-token";

export function isAgentServiceToken(req: Request): boolean {
  const token = req.header("x-agent-service-token");
  return !!token && token === AGENT_SERVICE_TOKEN;
}

export function requireAgentService(req: Request, res: Response, next: NextFunction) {
  if (!isAgentServiceToken(req)) {
    return res.status(403).json({ error: "agent_service_token_required" });
  }
  next();
}

/**
 * Wraps an existing auth chain (e.g. `requireAuth, requireRole("client",
 * "company")`) so the agent service can also reach a route by presenting
 * its shared-secret token instead of a user session -- for routes the
 * orchestrator calls as a tool (GET /api/volunteers, GET /api/vendors),
 * not ones a human session is expected to drive.
 */
export function allowAgentServiceOr(
  ...middlewares: Array<(req: Request, res: Response, next: NextFunction) => unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (isAgentServiceToken(req)) return next();
    let i = 0;
    const run = (err?: unknown) => {
      if (err) return next(err);
      const mw = middlewares[i++];
      if (!mw) return next();
      mw(req, res, run);
    };
    run();
  };
}
