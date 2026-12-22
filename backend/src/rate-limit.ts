import { Request, Response, NextFunction } from "express";

/**
 * Minimal in-memory sliding-window rate limiter.
 *
 * Deliberately not Redis-backed: this app runs on Vercel serverless
 * functions, where a "warm" instance keeps this Map alive across requests
 * it handles, but a concurrent cold instance has its own copy. That means
 * this limiter is a per-instance bound, not a cluster-wide one -- it still
 * meaningfully raises the cost of brute-forcing login or hammering the
 * agent-trigger endpoint (an attacker needs to spread requests across many
 * cold starts to evade it at all), and it needs no new infrastructure. A
 * cluster-wide limit (e.g. via Upstash Redis, already compatible with
 * Vercel) is the natural upgrade if this ever needs to be airtight -- noted
 * in the deliverable's "known limitations".
 */

type Bucket = { count: number; windowStart: number };

const buckets = new Map<string, Bucket>();

// Periodically forget old buckets so this Map doesn't grow unbounded on a
// long-lived warm instance.
const MAX_BUCKETS = 50_000;

function keyFor(prefix: string, req: Request): string {
  const ip =
    (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
  return `${prefix}:${ip}`;
}

export function rateLimit(options: { windowMs: number; max: number; prefix: string }) {
  const { windowMs, max, prefix } = options;
  return (req: Request, res: Response, next: NextFunction) => {
    const key = keyFor(prefix, req);
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || now - existing.windowStart >= windowMs) {
      if (buckets.size >= MAX_BUCKETS) buckets.clear();
      buckets.set(key, { count: 1, windowStart: now });
      return next();
    }

    existing.count += 1;
    if (existing.count > max) {
      const retryAfterSeconds = Math.ceil((existing.windowStart + windowMs - now) / 1000);
      res.setHeader("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({ error: "rate_limited", retryAfterSeconds });
    }
    next();
  };
}
