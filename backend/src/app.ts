import express from "express";
import cors from "cors";
import { migrate, db } from "./db";
import { authRouter } from "./routes-auth";
import { router } from "./routes";
import { routerV2 } from "./routes-v2";
import { adminRouter } from "./routes-admin";
import { seed } from "./seed";

migrate();

const userCount = (db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }).c;
if (userCount === 0) {
  seed();
}

export const app = express();
app.use(cors());
app.use(express.json({ limit: "8mb" })); // generous enough for a base64 check-in selfie

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api", router);
app.use("/api", routerV2);
