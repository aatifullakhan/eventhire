import { Router } from "express";
import { randomUUID, randomBytes } from "crypto";
import { dbGet, dbRun } from "./db";
import { hashPassword, verifyPassword, createSession, requireAuth, AuthedRequest } from "./auth";
import { isValidEmail } from "./validate";
import { verifyGoogleIdToken, GoogleAuthError } from "./google-auth";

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

/**
 * "Continue with Google". Body: { credential, role? }.
 *
 * - credential is required: the signed ID-token JWT Google's button hands
 *   back to the frontend.
 * - role is only needed the first time a brand-new email signs in this
 *   way (this is a multi-role marketplace -- Google has no idea whether
 *   someone is a client, a company or a volunteer). If we don't have one
 *   yet and none was given, we tell the frontend so it can ask once and
 *   resubmit with the same credential + the chosen role, rather than
 *   making the person fill out a form Google already answered for us
 *   (name/email). Every other profile field (bio, services, city, ...)
 *   is optional at signup already -- see POST /signup above -- so there's
 *   nothing else that *has* to be collected before the account can exist.
 */
authRouter.post("/google", async (req, res) => {
  let identity;
  try {
    identity = await verifyGoogleIdToken(req.body?.credential);
  } catch (err) {
    if (err instanceof GoogleAuthError) return res.status(401).json({ error: err.message });
    throw err;
  }

  const existing = (await dbGet("SELECT * FROM users WHERE email = ?", [identity.email])) as any;

  if (existing) {
    if (!existing.google_id) {
      await dbRun("UPDATE users SET google_id = ? WHERE id = ?", [identity.googleId, existing.id]);
    } else if (existing.google_id !== identity.googleId) {
      // Extremely unlikely (would mean Google issued the same email under
      // two different account ids), but don't silently relink a different
      // Google account onto an existing one.
      return res.status(409).json({ error: "google_account_mismatch" });
    }
    const token = await createSession(existing.id);
    return res.json({
      token,
      user: { id: existing.id, role: existing.role, name: existing.name, email: existing.email },
    });
  }

  const role = req.body?.role;
  if (!role || !["client", "company", "volunteer"].includes(role)) {
    return res.json({ needsRole: true, name: identity.name, email: identity.email });
  }

  const id = randomUUID();
  // Never-revealed placeholder so password_hash/password_salt (NOT NULL
  // for every account) stay meaningful columns rather than needing a
  // nullable carve-out just for this one signup path. Nobody can log in
  // with it -- it's 64 random bytes nobody, including this account's
  // owner, ever sees.
  const { hash, salt } = hashPassword(randomBytes(64).toString("hex"));
  await dbRun(
    "INSERT INTO users (id, role, name, email, password_hash, password_salt, google_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, role, identity.name, identity.email, hash, salt, identity.googleId]
  );

  if (role === "company") {
    await dbRun("INSERT INTO companies (user_id, company_name, bio, services, city) VALUES (?, ?, ?, ?, ?)", [
      id,
      identity.name,
      "",
      "",
      "",
    ]);
  } else if (role === "volunteer") {
    await dbRun("INSERT INTO volunteers (user_id, bio, skills, city, profile_photo) VALUES (?, ?, ?, ?, ?)", [
      id,
      "",
      "",
      "",
      null,
    ]);
  }

  const token = await createSession(id);
  res.status(201).json({ token, user: { id, role, name: identity.name, email: identity.email } });
});
