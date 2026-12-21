import { Request, Response, NextFunction } from "express";

// Vercel Cron Jobs automatically send `Authorization: Bearer <value>` using
// whatever is in the project's CRON_SECRET env var, so this is zero-config
// once that env var is set -- no separate cron-specific wiring needed on
// the Vercel side. Falls back to a fixed dev value so `npm run dev` / local
// smoke tests can hit these routes without provisioning anything.
const CRON_SECRET = process.env.CRON_SECRET || "dev-cron-secret";

export function requireCronSecret(req: Request, res: Response, next: NextFunction) {
  const auth = req.header("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token || token !== CRON_SECRET) return res.status(403).json({ error: "cron_secret_required" });
  next();
}
