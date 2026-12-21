import { randomUUID, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { Request, Response, NextFunction } from "express";
import { db } from "./db";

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

export function createSession(userId: string): string {
  const token = randomUUID() + randomUUID();
  db.prepare("INSERT INTO sessions (token, user_id) VALUES (?, ?)").run(token, userId);
  return token;
}

export interface AuthedRequest extends Request {
  user?: { id: string; role: string; name: string; email: string };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) return res.status(401).json({ error: "missing_token" });
  const session = db.prepare("SELECT * FROM sessions WHERE token = ?").get(token) as any;
  if (!session) return res.status(401).json({ error: "invalid_token" });
  const user = db.prepare("SELECT id, role, name, email FROM users WHERE id = ?").get(session.user_id) as any;
  if (!user) return res.status(401).json({ error: "invalid_token" });
  req.user = user;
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
