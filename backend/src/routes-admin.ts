import { Router } from "express";
import { dbGet, dbAll, dbRun } from "./db";
import { requireAdmin } from "./admin";
import { serializeCompanyProfile, serializeVolunteerProfile } from "./routes";
import { notify } from "./notify";
import { validateBody, sendValidationError, ValidationError } from "./validate";

export const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.get("/verifications", async (_req, res) => {
  const pendingVolunteerRows = (await dbAll(
    "SELECT user_id FROM volunteers WHERE id_verification_status = 'pending'"
  )) as any[];
  const pendingCompanyRows = (await dbAll(
    "SELECT user_id FROM companies WHERE verification_status = 'pending'"
  )) as any[];
  const pendingVolunteers = await Promise.all(pendingVolunteerRows.map((r) => serializeVolunteerProfile(r.user_id, r.user_id)));
  const pendingCompanies = await Promise.all(pendingCompanyRows.map((r) => serializeCompanyProfile(r.user_id, r.user_id)));
  res.json({ volunteers: pendingVolunteers, companies: pendingCompanies });
});

adminRouter.post("/volunteers/:id/verify", async (req, res) => {
  let body;
  try {
    body = validateBody(req.body, { status: { required: true, type: "string", oneOf: ["verified", "rejected"] as const } } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const v = (await dbGet("SELECT * FROM volunteers WHERE user_id = ?", [req.params.id])) as any;
  if (!v) return res.status(404).json({ error: "not_found" });
  await dbRun("UPDATE volunteers SET id_verification_status = ?, id_verified = ? WHERE user_id = ?", [
    body.status,
    body.status === "verified" ? 1 : 0,
    req.params.id,
  ]);
  notify(
    req.params.id,
    body.status === "verified" ? "id_verified" : "id_rejected",
    body.status === "verified" ? "Your ID was verified." : "Your ID verification was declined -- you can resubmit.",
    { type: "profile", id: req.params.id }
  );
  res.json({ ok: true, profile: await serializeVolunteerProfile(req.params.id, req.params.id) });
});

adminRouter.post("/companies/:id/verify", async (req, res) => {
  let body;
  try {
    body = validateBody(req.body, { status: { required: true, type: "string", oneOf: ["verified", "rejected"] as const } } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const c = (await dbGet("SELECT * FROM companies WHERE user_id = ?", [req.params.id])) as any;
  if (!c) return res.status(404).json({ error: "not_found" });
  await dbRun("UPDATE companies SET verification_status = ?, verified = ? WHERE user_id = ?", [
    body.status,
    body.status === "verified" ? 1 : 0,
    req.params.id,
  ]);
  notify(
    req.params.id,
    body.status === "verified" ? "company_verified" : "company_rejected",
    body.status === "verified" ? "Your company was verified." : "Your company verification was declined -- you can resubmit.",
    { type: "profile", id: req.params.id }
  );
  res.json({ ok: true, profile: await serializeCompanyProfile(req.params.id, req.params.id) });
});
