import { randomUUID, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { Request, Response, NextFunction } from "express";
import { dbGet, dbRun } from "./db";

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const candidate = scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, "hex");
  if (candidate.length !== stored.length) return false;
  return timingSafeEqual(candidate, stored);
}

export async function createSession(userId: string): Promise<string> {
  const token = randomUUID() + randomUUID();
  await dbRun("INSERT INTO sessions (token, user_id) VALUES (?, ?)", [token, userId]);
  return token;
}

export interface AuthedRequest extends Request {
  user?: { id: string; role: string; name: string; email: string };
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) return res.status(401).json({ error: "missing_token" });
  const session = (await dbGet("SELECT * FROM sessions WHERE token = ?", [token])) as any;
  if (!session) return res.status(401).json({ error: "invalid_token" });
  const user = (await dbGet("SELECT id, role, name, email FROM users WHERE id = ?", [session.user_id])) as any;
  if (!user) return res.status(401).json({ error: "invalid_token" });
  req.user = user;
  next();
}

/**
 * Like requireAuth, but never rejects the request -- it just populates
 * req.user when a valid token is present, leaving it undefined otherwise.
 * For routes that are genuinely public (profile pages, browse listings)
 * but still need to know who's asking, so a logged-in viewer who has
 * actually earned visibility into contact details (see
 * viewerCanSeeContact in routes.ts) gets them, while an anonymous or
 * unrelated viewer does not.
 */
export async function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (token) {
    const session = (await dbGet("SELECT * FROM sessions WHERE token = ?", [token])) as any;
    if (session) {
      const user = (await dbGet("SELECT id, role, name, email FROM users WHERE id = ?", [session.user_id])) as any;
      if (user) req.user = user;
    }
  }
  next();
}

export function requireRole(...roles: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "forbidden", requires: roles });
    }
    next();
  };
}
