import { Router } from "express";
import { db } from "./db";
import { requireAdmin } from "./admin";
import { serializeCompanyProfile, serializeVolunteerProfile } from "./routes";
import { notify } from "./notify";
import { validateBody, sendValidationError, ValidationError } from "./validate";

export const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.get("/verifications", (_req, res) => {
  const pendingVolunteers = (
    db.prepare("SELECT user_id FROM volunteers WHERE id_verification_status = 'pending'").all() as any[]
  ).map((r) => serializeVolunteerProfile(r.user_id));
  const pendingCompanies = (
    db.prepare("SELECT user_id FROM companies WHERE verification_status = 'pending'").all() as any[]
  ).map((r) => serializeCompanyProfile(r.user_id));
  res.json({ volunteers: pendingVolunteers, companies: pendingCompanies });
});

adminRouter.post("/volunteers/:id/verify", (req, res) => {
  let body;
  try {
    body = validateBody(req.body, { status: { required: true, type: "string", oneOf: ["verified", "rejected"] as const } } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const v = db.prepare("SELECT * FROM volunteers WHERE user_id = ?").get(req.params.id) as any;
  if (!v) return res.status(404).json({ error: "not_found" });
  db.prepare("UPDATE volunteers SET id_verification_status = ?, id_verified = ? WHERE user_id = ?").run(
    body.status,
    body.status === "verified" ? 1 : 0,
    req.params.id
  );
  notify(
    req.params.id,
    body.status === "verified" ? "id_verified" : "id_rejected",
    body.status === "verified" ? "Your ID was verified." : "Your ID verification was declined -- you can resubmit.",
    { type: "profile", id: req.params.id }
  );
  res.json({ ok: true, profile: serializeVolunteerProfile(req.params.id) });
});

adminRouter.post("/companies/:id/verify", (req, res) => {
  let body;
  try {
    body = validateBody(req.body, { status: { required: true, type: "string", oneOf: ["verified", "rejected"] as const } } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const c = db.prepare("SELECT * FROM companies WHERE user_id = ?").get(req.params.id) as any;
  if (!c) return res.status(404).json({ error: "not_found" });
  db.prepare("UPDATE companies SET verification_status = ?, verified = ? WHERE user_id = ?").run(
    body.status,
    body.status === "verified" ? 1 : 0,
    req.params.id
  );
  notify(
    req.params.id,
    body.status === "verified" ? "company_verified" : "company_rejected",
    body.status === "verified" ? "Your company was verified." : "Your company verification was declined -- you can resubmit.",
    { type: "profile", id: req.params.id }
  );
  res.json({ ok: true, profile: serializeCompanyProfile(req.params.id) });
});
