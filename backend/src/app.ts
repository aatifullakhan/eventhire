import express from "express";
import cors from "cors";
import { migrate, dbGet } from "./db";
import { authRouter } from "./routes-auth";
import { router } from "./routes";
import { routerV2 } from "./routes-v2";
import { adminRouter } from "./routes-admin";
import { agentRouter } from "./routes-agent";
import { approvalsRouter } from "./routes-approvals";
import { cronRouter } from "./routes-cron";
import { seed } from "./seed";
import { rateLimit } from "./rate-limit";

// Postgres setup is async, and this file is compiled as CommonJS (no
// top-level await). A warm serverless instance only pays this cost once --
// `ready` resolves on first run and every later request awaits an
// already-resolved promise.
const ready: Promise<void> = (async () => {
  await migrate();
  const userCount = ((await dbGet("SELECT COUNT(*) as c FROM users")) as { c: number }).c;
  if (userCount === 0) {
    await seed();
  }
})();

export const app = express();
// FRONTEND_URL, when set, pins CORS to the actual deployed frontend origin
// instead of allowing any origin. Left permissive by default (unset) so
// this doesn't break local dev or a not-yet-configured deployment.
const allowedOrigin = process.env.FRONTEND_URL;
app.use(cors(allowedOrigin ? { origin: allowedOrigin } : undefined));
app.get("/health", (_req, res) => res.json({ ok: true }));

app.use(express.json({ limit: "8mb" })); // generous enough for a base64 check-in selfie
app.use(async (_req, _res, next) => {
  await ready;
  next();
});

// Auth endpoints: tight limit, since these are the brute-force/credential-
// stuffing/account-enumeration surface.
app.use("/api/auth/login", rateLimit({ windowMs: 60_000, max: 10, prefix: "login" }));
app.use("/api/auth/signup", rateLimit({ windowMs: 60_000, max: 10, prefix: "signup" }));
app.use("/api/auth/google", rateLimit({ windowMs: 60_000, max: 10, prefix: "google-auth" }));
// Everything else under /api: a looser general ceiling so no single client
// (or runaway script) can hammer the API or repeatedly re-trigger agent runs.
app.use("/api", rateLimit({ windowMs: 60_000, max: 120, prefix: "api" }));

app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api/agent", agentRouter);
app.use("/api/cron", cronRouter);
app.use("/api", router);
app.use("/api", routerV2);
app.use("/api", approvalsRouter);
