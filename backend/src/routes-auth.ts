import { Router } from "express";
import { randomUUID } from "crypto";
import { dbGet, dbRun } from "./db";
import { hashPassword, verifyPassword, createSession, requireAuth, AuthedRequest } from "./auth";
import { isValidEmail } from "./validate";

export const authRouter = Router();

authRouter.post("/signup", async (req, res) => {
  const { role, name, email, phone, password, ...profile } = req.body;
  const fields: Record<string, string> = {};
  if (!role || !["client", "company", "volunteer"].includes(role)) fields.role = "must_be_client_company_or_volunteer";
  if (!name || String(name).trim().length < 2) fields.name = "required";
  if (!email || !isValidEmail(email)) fields.email = "must_be_a_valid_email";
  if (!password || String(password).length < 6) fields.password = "must_be_at_least_6_characters";
  if (Object.keys(fields).length > 0) return res.status(400).json({ error: "invalid_body", fields });

  const existing = (await dbGet("SELECT id FROM users WHERE email = ?", [email]));
  if (existing) return res.status(409).json({ error: "email_taken" });

  const id = randomUUID();
  const { hash, salt } = hashPassword(password);
  (await dbRun(
    "INSERT INTO users (id, role, name, email, phone, password_hash, password_salt) VALUES (?, ?, ?, ?, ?, ?, ?)"
  , [id, role, name, email, phone ?? null, hash, salt]));

  if (role === "company") {
    (await dbRun(
      "INSERT INTO companies (user_id, company_name, bio, services, city) VALUES (?, ?, ?, ?, ?)"
    , [id, profile.companyName ?? name, profile.bio ?? "", profile.services ?? "", profile.city ?? ""]));
  } else if (role === "volunteer") {
    (await dbRun(
      "INSERT INTO volunteers (user_id, bio, skills, city, profile_photo) VALUES (?, ?, ?, ?, ?)"
    , [id, profile.bio ?? "", profile.skills ?? "", profile.city ?? "", profile.profilePhoto ?? null]));
  }

  const token = await createSession(id);
  res.status(201).json({ token, user: { id, role, name, email } });
});

authRouter.post("/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: "invalid_body" });
  const user = (await dbGet("SELECT * FROM users WHERE email = ?", [email])) as any;
  if (!user || !verifyPassword(password, user.password_hash, user.password_salt)) {
    return res.status(401).json({ error: "invalid_credentials" });
  }
  const token = await createSession(user.id);
  res.json({ token, user: { id: user.id, role: user.role, name: user.name, email: user.email } });
});

authRouter.get("/me", requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});
