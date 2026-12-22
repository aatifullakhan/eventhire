import { Router } from "express";
import { randomUUID } from "crypto";
import { dbGet, dbAll, dbRun } from "./db";
import { requireAuth, requireRole, AuthedRequest } from "./auth";
import { allowAgentServiceOr } from "./agent-auth";
import { validateBody, sendValidationError, ValidationError, parsePagination } from "./validate";
import { notify, serializeNotification } from "./notify";
import { serializeVolunteerProfile, serializeCompanyProfile, serializeEvent, serializeRoleWithEvent } from "./routes";

export const routerV2 = Router();

// =========================================================================
// Worker skill profiles -- languages & certifications on top of existing skills
// =========================================================================

routerV2.post("/volunteers/me/skills", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  let body;
  try {
    body = validateBody(req.body, {
      skills: { type: "string", maxLength: 2000 },
      languages: { type: "string", maxLength: 500 },
      certifications: { type: "string", maxLength: 1000 },
      bio: { type: "string", maxLength: 2000 },
      city: { type: "string", maxLength: 80 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const sets: string[] = [];
  const params: any[] = [];
  for (const [col, key] of [
    ["skills", "skills"],
    ["languages", "languages"],
    ["certifications", "certifications"],
    ["bio", "bio"],
    ["city", "city"],
  ] as const) {
    if (body[key] !== undefined) {
      sets.push(`${col} = ?`);
      params.push(body[key]);
    }
  }
  if (sets.length > 0) {
    params.push(req.user!.id);
    await dbRun(`UPDATE volunteers SET ${sets.join(", ")} WHERE user_id = ?`, params);
  }
  res.json({ ok: true, profile: await serializeVolunteerProfile(req.user!.id, req.user!.id) });
});

// =========================================================================
// Direct staff hiring -- a client hires a named, verified volunteer directly
// =========================================================================

async function serializeDirectOffer(o: any, viewerId?: string) {
  return {
    id: o.id,
    clientUserId: o.client_user_id,
    volunteerUserId: o.volunteer_user_id,
    // viewerId matters here specifically: a pending offer is not a reason
    // to hand the client the volunteer's phone/email (that was the actual
    // production leak -- GET /offers/sent returned a volunteer's raw
    // contact details to a client who'd merely sent them an offer, before
    // the volunteer had even responded). Once accepted, a direct_hires row
    // exists and viewerCanSeeContact picks that up naturally.
    volunteer: await serializeVolunteerProfile(o.volunteer_user_id, viewerId),
    title: o.title,
    description: o.description,
    eventName: o.event_name,
    city: o.city,
    workDate: o.work_date,
    payAmount: o.pay_amount,
    payUnit: o.pay_unit,
    status: o.status,
    createdAt: o.created_at,
  };
}

function serializeDirectHire(h: any) {
  return {
    id: h.id,
    offerId: h.offer_id,
    clientUserId: h.client_user_id,
    volunteerUserId: h.volunteer_user_id,
    title: h.title,
    eventName: h.event_name,
    city: h.city,
    workDate: h.work_date,
    payAmount: h.pay_amount,
    payUnit: h.pay_unit,
    status: h.status,
    checkinPhoto: h.checkin_photo,
    checkinAt: h.checkin_at,
    completedAt: h.completed_at,
    noShowReason: h.no_show_reason,
    disputeReason: h.dispute_reason,
    disputeRaisedBy: h.dispute_raised_by,
    disputeRaisedAt: h.dispute_raised_at,
    disputeResolvedAt: h.dispute_resolved_at,
    createdAt: h.created_at,
    direct: true,
  };
}

// A client browses verified volunteers to hire directly (no company/event
// needed). Also reachable by the Python agent service's staffing_agent
// (via its shared-secret token in place of a user session), since it needs
// the same candidate list when drafting a staffing plan.
routerV2.get("/volunteers", allowAgentServiceOr(requireAuth, requireRole("client", "company")), async (req: AuthedRequest, res) => {
  const { limit, offset } = parsePagination(req.query);
  const { city, skill } = req.query as Record<string, string | undefined>;
  const clauses = ["1=1"];
  const params: any[] = [];
  if (city) {
    clauses.push("v.city LIKE ?");
    params.push(`%${city}%`);
  }
  if (skill) {
    clauses.push("v.skills LIKE ?");
    params.push(`%${skill}%`);
  }
  const where = clauses.join(" AND ");
  const total = ((await dbGet(`SELECT COUNT(*) as c FROM volunteers v WHERE ${where}`, [...params])) as any).c;
  const rows = (await dbAll(
    `SELECT v.user_id FROM volunteers v WHERE ${where} ORDER BY v.rating_sum DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  )) as any[];
  res.json({
    items: await Promise.all(rows.map((r) => serializeVolunteerProfile(r.user_id, req.user?.id))),
    total,
    limit,
    offset,
  });
});

routerV2.post("/volunteers/:id/offers", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  const volunteer = (await dbGet("SELECT * FROM volunteers WHERE user_id = ?", [req.params.id])) as any;
  if (!volunteer) return res.status(404).json({ error: "volunteer_not_found" });
  let body;
  try {
    // All of these are required -- not just `title` -- because an offer
    // with a blank description/event/city/date/pay is unusable to the
    // volunteer deciding whether to accept it (they'd be accepting a job
    // with no actual information), and previously nothing stopped a form
    // submission like {title: "iok", description: "", ...} from reaching
    // the marketplace as a real pending offer.
    body = validateBody(req.body, {
      title: { required: true, type: "string", minLength: 3, maxLength: 120 },
      description: { required: true, type: "string", minLength: 10, maxLength: 2000 },
      eventName: { required: true, type: "string", minLength: 2, maxLength: 120 },
      city: { required: true, type: "string", minLength: 2, maxLength: 80 },
      workDate: { required: true, type: "string", maxLength: 20 },
      payAmount: { required: true, type: "number", min: 1, max: 1_000_000_000 },
      payUnit: { type: "string", oneOf: ["per_event", "per_day", "per_hour"] as const },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const id = randomUUID();
  await dbRun(
    `INSERT INTO direct_offers (id, client_user_id, volunteer_user_id, title, description, event_name, city, work_date, pay_amount, pay_unit)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      req.user!.id,
      req.params.id,
      body.title,
      body.description ?? "",
      body.eventName ?? "",
      body.city ?? "",
      body.workDate ?? null,
      body.payAmount ?? null,
      body.payUnit ?? "per_event",
    ]
  );
  notify(String(req.params.id), "direct_offer_received", `${req.user!.name} wants to hire you directly for "${body.title}".`, {
    type: "direct_offer",
    id,
  });
  res.status(201).json(
    await serializeDirectOffer(await dbGet("SELECT * FROM direct_offers WHERE id = ?", [id]), req.user!.id)
  );
});

routerV2.get("/clients/me/offers", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  const rows = (await dbAll("SELECT * FROM direct_offers WHERE client_user_id = ? ORDER BY created_at DESC", [
    req.user!.id,
  ])) as any[];
  res.json(await Promise.all(rows.map((r) => serializeDirectOffer(r, req.user!.id))));
});

routerV2.get("/volunteers/me/offers", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const rows = (await dbAll("SELECT * FROM direct_offers WHERE volunteer_user_id = ? ORDER BY created_at DESC", [
    req.user!.id,
  ])) as any[];
  res.json(await Promise.all(rows.map((r) => serializeDirectOffer(r, req.user!.id))));
});

routerV2.post("/offers/:id/accept", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const offer = (await dbGet("SELECT * FROM direct_offers WHERE id = ?", [req.params.id])) as any;
  if (!offer) return res.status(404).json({ error: "offer_not_found" });
  if (offer.volunteer_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  if (offer.status !== "pending") return res.status(409).json({ error: "already_decided" });
  await dbRun("UPDATE direct_offers SET status = 'accepted' WHERE id = ?", [offer.id]);
  const hireId = randomUUID();
  await dbRun(
    `INSERT INTO direct_hires (id, offer_id, client_user_id, volunteer_user_id, title, event_name, city, work_date, pay_amount, pay_unit)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      hireId,
      offer.id,
      offer.client_user_id,
      offer.volunteer_user_id,
      offer.title,
      offer.event_name,
      offer.city,
      offer.work_date,
      offer.pay_amount,
      offer.pay_unit,
    ]
  );
  notify(offer.client_user_id, "direct_offer_accepted", `Your direct hire offer for "${offer.title}" was accepted.`, {
    type: "direct_hire",
    id: hireId,
  });
  res.json({ ok: true, hire: serializeDirectHire(await dbGet("SELECT * FROM direct_hires WHERE id = ?", [hireId])) });
});

routerV2.post("/offers/:id/decline", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const offer = (await dbGet("SELECT * FROM direct_offers WHERE id = ?", [req.params.id])) as any;
  if (!offer) return res.status(404).json({ error: "offer_not_found" });
  if (offer.volunteer_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  if (offer.status !== "pending") return res.status(409).json({ error: "already_decided" });
  await dbRun("UPDATE direct_offers SET status = 'declined' WHERE id = ?", [offer.id]);
  notify(offer.client_user_id, "direct_offer_declined", `Your direct hire offer for "${offer.title}" was declined.`, {
    type: "direct_offer",
    id: offer.id,
  });
  res.json({ ok: true });
});

routerV2.get("/clients/me/direct-hires", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  const rows = (await dbAll("SELECT * FROM direct_hires WHERE client_user_id = ? ORDER BY created_at DESC", [
    req.user!.id,
  ])) as any[];
  res.json(rows.map(serializeDirectHire));
});

routerV2.get("/volunteers/me/direct-hires", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const rows = (await dbAll("SELECT * FROM direct_hires WHERE volunteer_user_id = ? ORDER BY created_at DESC", [
    req.user!.id,
  ])) as any[];
  res.json(rows.map(serializeDirectHire));
});

routerV2.post("/direct-hires/:id/checkin", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM direct_hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  if (hire.volunteer_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  if (hire.status !== "hired") return res.status(409).json({ error: "already_checked_in" });
  const { photo } = req.body;
  if (!photo) return res.status(400).json({ error: "photo_required" });
  await dbRun("UPDATE direct_hires SET status = 'checked_in', checkin_photo = ?, checkin_at = now() WHERE id = ?", [
    photo,
    hire.id,
  ]);
  notify(hire.client_user_id, "direct_hire_checked_in", `Your hire checked in for "${hire.title}".`, {
    type: "direct_hire",
    id: hire.id,
  });
  res.json({ ok: true, hire: serializeDirectHire(await dbGet("SELECT * FROM direct_hires WHERE id = ?", [hire.id])) });
});

routerV2.post("/direct-hires/:id/complete", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM direct_hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  if (hire.client_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  if (hire.status !== "checked_in") return res.status(409).json({ error: "not_checked_in" });
  await dbRun("UPDATE direct_hires SET status = 'completed', completed_at = now() WHERE id = ?", [hire.id]);
  notify(hire.volunteer_user_id, "direct_hire_completed", `"${hire.title}" was marked complete. Leave a review when ready.`, {
    type: "direct_hire",
    id: hire.id,
  });
  res.json({ ok: true, hire: serializeDirectHire(await dbGet("SELECT * FROM direct_hires WHERE id = ?", [hire.id])) });
});

routerV2.post("/direct-hires/:id/no-show", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM direct_hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  if (hire.client_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  if (hire.status === "completed" || hire.status === "no_show")
    return res.status(409).json({ error: "cannot_mark_no_show" });
  let body;
  try {
    body = validateBody(req.body, { reason: { type: "string", maxLength: 1000 } } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  await dbRun("UPDATE direct_hires SET status = 'no_show', no_show_reason = ? WHERE id = ?", [
    body.reason ?? null,
    hire.id,
  ]);
  notify(hire.volunteer_user_id, "direct_hire_no_show", `You were marked as a no-show for "${hire.title}".`, {
    type: "direct_hire",
    id: hire.id,
  });
  res.json({ ok: true, hire: serializeDirectHire(await dbGet("SELECT * FROM direct_hires WHERE id = ?", [hire.id])) });
});

routerV2.post("/direct-hires/:id/dispute", requireAuth, async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM direct_hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  const isClient = req.user!.role === "client" && hire.client_user_id === req.user!.id;
  const isVolunteer = req.user!.role === "volunteer" && hire.volunteer_user_id === req.user!.id;
  if (!isClient && !isVolunteer) return res.status(403).json({ error: "forbidden" });
  let body;
  try {
    body = validateBody(req.body, { reason: { required: true, type: "string", maxLength: 1000 } } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  await dbRun(
    "UPDATE direct_hires SET dispute_reason = ?, dispute_raised_by = ?, dispute_raised_at = now(), dispute_resolved_at = NULL WHERE id = ?",
    [body.reason, req.user!.id, hire.id]
  );
  const otherParty = isClient ? hire.volunteer_user_id : hire.client_user_id;
  notify(otherParty, "direct_dispute_raised", `An issue was raised on "${hire.title}" -- take a look.`, {
    type: "direct_hire",
    id: hire.id,
  });
  res.json({ ok: true, hire: serializeDirectHire(await dbGet("SELECT * FROM direct_hires WHERE id = ?", [hire.id])) });
});

routerV2.post("/direct-hires/:id/dispute/resolve", requireAuth, async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM direct_hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  const isClient = req.user!.role === "client" && hire.client_user_id === req.user!.id;
  const isVolunteer = req.user!.role === "volunteer" && hire.volunteer_user_id === req.user!.id;
  if (!isClient && !isVolunteer) return res.status(403).json({ error: "forbidden" });
  if (!hire.dispute_reason) return res.status(409).json({ error: "no_dispute_open" });
  await dbRun("UPDATE direct_hires SET dispute_resolved_at = now() WHERE id = ?", [hire.id]);
  res.json({ ok: true, hire: serializeDirectHire(await dbGet("SELECT * FROM direct_hires WHERE id = ?", [hire.id])) });
});

routerV2.post("/direct-reviews", requireAuth, async (req: AuthedRequest, res) => {
  const { directHireId, rating, comment } = req.body;
  if (!directHireId || !rating || rating < 1 || rating > 5) return res.status(400).json({ error: "invalid_body" });
  const hire = (await dbGet("SELECT * FROM direct_hires WHERE id = ?", [directHireId])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });

  let toUserId: string;
  if (req.user!.role === "client") {
    if (hire.client_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
    toUserId = hire.volunteer_user_id;
  } else if (req.user!.role === "volunteer") {
    if (hire.volunteer_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
    toUserId = hire.client_user_id;
  } else {
    return res.status(403).json({ error: "forbidden" });
  }

  const existing = await dbGet("SELECT id FROM direct_reviews WHERE direct_hire_id = ? AND from_user_id = ?", [
    directHireId,
    req.user!.id,
  ]);
  if (existing) return res.status(409).json({ error: "already_reviewed" });

  const id = randomUUID();
  await dbRun(
    "INSERT INTO direct_reviews (id, direct_hire_id, from_user_id, to_user_id, rating, comment) VALUES (?, ?, ?, ?, ?, ?)",
    [id, directHireId, req.user!.id, toUserId, rating, comment ?? ""]
  );

  if (req.user!.role === "client") {
    await dbRun("UPDATE volunteers SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE user_id = ?", [
      rating,
      toUserId,
    ]);
  }

  res.status(201).json({ ok: true });
});

// =========================================================================
// Emergency staff replacement -- suggest available verified volunteers when
// a hire is marked no-show (semi-automated: this app has no SMS/push channel
// to blast offers out, so it surfaces a ranked shortlist for the company or
// client to contact/re-hire manually).
// =========================================================================

async function suggestReplacements(city: string, excludeUserId: string, workDate: string | null) {
  const clauses = ["v.user_id != ?"];
  const params: any[] = [excludeUserId];
  if (city) {
    clauses.push("v.city LIKE ?");
    params.push(`%${city}%`);
  }
  // Exclude volunteers already hired (not no_show) for the same work date, where known.
  if (workDate) {
    clauses.push(
      `v.user_id NOT IN (
         SELECT volunteer_user_id FROM hires h JOIN roles r ON r.id = h.role_id
         WHERE r.work_date = ? AND h.status != 'no_show'
         UNION
         SELECT volunteer_user_id FROM direct_hires WHERE work_date = ? AND status != 'no_show'
       )`
    );
    params.push(workDate, workDate);
  }
  const where = clauses.join(" AND ");
  const rows = (await dbAll(
    `SELECT v.user_id FROM volunteers v
     WHERE ${where}
     ORDER BY (v.rating_sum * 1.0 / NULLIF(v.rating_count, 0)) DESC, v.id_verified DESC
     LIMIT 8`,
    params
  )) as any[];
  return Promise.all(rows.map((r) => serializeVolunteerProfile(r.user_id)));
}

// Suggest replacements for a no-show on a company-run role hire.
routerV2.get("/hires/:id/replacements", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [hire.role_id])) as any;
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  if (event.company_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  const suggestions = await suggestReplacements(event.city, hire.volunteer_user_id, role.work_date);
  res.json({ items: suggestions });
});

// Suggest replacements for a no-show on a direct client hire.
routerV2.get("/direct-hires/:id/replacements", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM direct_hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  if (hire.client_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  const suggestions = await suggestReplacements(hire.city, hire.volunteer_user_id, hire.work_date);
  res.json({ items: suggestions });
});

// =========================================================================
// Vendor marketplace -- venue, catering, decoration, photography, sound, equipment
// =========================================================================

const VENDOR_CATEGORIES = ["venue", "catering", "decoration", "photography", "sound", "equipment"] as const;

function serializeVendor(v: any) {
  return {
    id: v.id,
    ownerUserId: v.owner_user_id,
    category: v.category,
    name: v.name,
    description: v.description,
    city: v.city,
    priceRange: v.price_range,
    contactPhone: v.contact_phone,
    rating: v.rating_count > 0 ? Math.round((v.rating_sum / v.rating_count) * 10) / 10 : null,
    ratingCount: v.rating_count,
    createdAt: v.created_at,
  };
}

async function serializeVendorRequest(r: any) {
  return {
    id: r.id,
    vendorId: r.vendor_id,
    vendor: serializeVendor(await dbGet("SELECT * FROM vendors WHERE id = ?", [r.vendor_id])),
    requesterUserId: r.requester_user_id,
    eventId: r.event_id,
    message: r.message,
    status: r.status,
    quoteAmount: r.quote_amount,
    responseMessage: r.response_message,
    createdAt: r.created_at,
  };
}

routerV2.get("/vendors", async (req, res) => {
  const { limit, offset } = parsePagination(req.query);
  const { category, city } = req.query as Record<string, string | undefined>;
  const clauses = ["1=1"];
  const params: any[] = [];
  if (category) {
    clauses.push("category = ?");
    params.push(category);
  }
  if (city) {
    clauses.push("city LIKE ?");
    params.push(`%${city}%`);
  }
  const where = clauses.join(" AND ");
  const total = ((await dbGet(`SELECT COUNT(*) as c FROM vendors WHERE ${where}`, [...params])) as any).c;
  const rows = (await dbAll(`SELECT * FROM vendors WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [
    ...params,
    limit,
    offset,
  ])) as any[];
  res.json({ items: rows.map(serializeVendor), total, limit, offset, categories: VENDOR_CATEGORIES });
});

// Any company can list a vendor service it offers (keeps auth simple -- no separate vendor role).
routerV2.post("/vendors", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  let body;
  try {
    body = validateBody(req.body, {
      category: { required: true, type: "string", oneOf: VENDOR_CATEGORIES },
      name: { required: true, type: "string", maxLength: 120 },
      description: { type: "string", maxLength: 2000 },
      city: { type: "string", maxLength: 80 },
      priceRange: { type: "string", maxLength: 80 },
      contactPhone: { type: "string", maxLength: 30 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const id = randomUUID();
  await dbRun(
    `INSERT INTO vendors (id, owner_user_id, category, name, description, city, price_range, contact_phone)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      req.user!.id,
      body.category,
      body.name,
      body.description ?? "",
      body.city ?? "",
      body.priceRange ?? "",
      body.contactPhone ?? null,
    ]
  );
  res.status(201).json(serializeVendor(await dbGet("SELECT * FROM vendors WHERE id = ?", [id])));
});

routerV2.get("/vendors/me/mine", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const rows = (await dbAll("SELECT * FROM vendors WHERE owner_user_id = ? ORDER BY created_at DESC", [
    req.user!.id,
  ])) as any[];
  res.json(rows.map(serializeVendor));
});

routerV2.post("/vendors/:id/requests", requireAuth, requireRole("client", "company"), async (req: AuthedRequest, res) => {
  const vendor = (await dbGet("SELECT * FROM vendors WHERE id = ?", [req.params.id])) as any;
  if (!vendor) return res.status(404).json({ error: "vendor_not_found" });
  let body;
  try {
    body = validateBody(req.body, {
      message: { type: "string", maxLength: 2000 },
      eventId: { type: "string", maxLength: 60 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const id = randomUUID();
  await dbRun("INSERT INTO vendor_requests (id, vendor_id, requester_user_id, event_id, message) VALUES (?, ?, ?, ?, ?)", [
    id,
    vendor.id,
    req.user!.id,
    body.eventId ?? null,
    body.message ?? "",
  ]);
  notify(vendor.owner_user_id, "vendor_request_received", `A new quote request came in for "${vendor.name}".`, {
    type: "vendor_request",
    id,
  });
  res.status(201).json(await serializeVendorRequest(await dbGet("SELECT * FROM vendor_requests WHERE id = ?", [id])));
});

routerV2.get("/vendors/me/requests", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const rows = (await dbAll(
    `SELECT vr.* FROM vendor_requests vr JOIN vendors v ON v.id = vr.vendor_id
     WHERE v.owner_user_id = ? ORDER BY vr.created_at DESC`,
    [req.user!.id]
  )) as any[];
  res.json(await Promise.all(rows.map(serializeVendorRequest)));
});

routerV2.get("/vendor-requests/mine", requireAuth, requireRole("client", "company"), async (req: AuthedRequest, res) => {
  const rows = (await dbAll("SELECT * FROM vendor_requests WHERE requester_user_id = ? ORDER BY created_at DESC", [
    req.user!.id,
  ])) as any[];
  res.json(await Promise.all(rows.map(serializeVendorRequest)));
});

routerV2.post("/vendor-requests/:id/respond", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const request = (await dbGet("SELECT * FROM vendor_requests WHERE id = ?", [req.params.id])) as any;
  if (!request) return res.status(404).json({ error: "request_not_found" });
  const vendor = (await dbGet("SELECT * FROM vendors WHERE id = ?", [request.vendor_id])) as any;
  if (vendor.owner_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  let body;
  try {
    body = validateBody(req.body, {
      status: { required: true, type: "string", oneOf: ["quoted", "declined", "booked"] as const },
      quoteAmount: { type: "number", min: 0, max: 1_000_000_000 },
      responseMessage: { type: "string", maxLength: 2000 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  await dbRun("UPDATE vendor_requests SET status = ?, quote_amount = ?, response_message = ? WHERE id = ?", [
    body.status,
    body.quoteAmount ?? null,
    body.responseMessage ?? "",
    request.id,
  ]);
  notify(request.requester_user_id, "vendor_request_responded", `"${vendor.name}" responded to your quote request.`, {
    type: "vendor_request",
    id: request.id,
  });
  res.json({
    ok: true,
    request: await serializeVendorRequest(await dbGet("SELECT * FROM vendor_requests WHERE id = ?", [request.id])),
  });
});

// =========================================================================
// AI event planner -- template/heuristic generator (no external LLM call is
// wired up in this deployment; this is a rule-based first draft the client
// can edit before posting the request, not a true generative-AI call).
// =========================================================================

const EVENT_PLAYBOOKS: Record<string, { roles: string[]; perGuestBudget: number; baseBudget: number }> = {
  wedding: {
    roles: ["Ushers", "Registration desk", "Photographer assist", "Decor crew", "Catering staff"],
    perGuestBudget: 1800,
    baseBudget: 150000,
  },
  corporate: {
    roles: ["Registration desk", "AV technician", "Ushers", "Hospitality staff"],
    perGuestBudget: 900,
    baseBudget: 60000,
  },
  college: {
    roles: ["Volunteers", "Stage crew", "Registration desk", "Security liaison"],
    perGuestBudget: 400,
    baseBudget: 25000,
  },
  other: { roles: ["Event staff", "Registration desk", "Ushers"], perGuestBudget: 600, baseBudget: 40000 },
};

function detectEventType(text: string): string {
  const t = text.toLowerCase();
  if (/wedding|marriage|sangeet|reception/.test(t)) return "wedding";
  if (/corporate|conference|offsite|product launch|seminar/.test(t)) return "corporate";
  if (/college|fest|campus|university/.test(t)) return "college";
  return "other";
}

routerV2.post("/ai/plan-event", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  let body: { description: string; guestCount?: number; city?: string };
  try {
    body = validateBody<{ description: string; guestCount?: number; city?: string }>(req.body, {
      description: { required: true, type: "string", maxLength: 4000 },
      guestCount: { type: "number", min: 1, max: 1_000_000 },
      city: { type: "string", maxLength: 80 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const eventType = detectEventType(body.description);
  const playbook = EVENT_PLAYBOOKS[eventType];
  const guestCount = body.guestCount ?? 100;
  const low = Math.round((playbook.baseBudget + playbook.perGuestBudget * guestCount * 0.8) / 1000) * 1000;
  const high = Math.round((playbook.baseBudget + playbook.perGuestBudget * guestCount * 1.3) / 1000) * 1000;
  res.json({
    note: "Generated from a rule-based template, not a live AI model -- review and edit before posting.",
    eventType: eventType.charAt(0).toUpperCase() + eventType.slice(1),
    suggestedRoles: playbook.roles,
    budgetRange: `\u20b9${low.toLocaleString("en-IN")} - \u20b9${high.toLocaleString("en-IN")}`,
    guestCount,
    details: `${body.description.trim()}\n\nSuggested staffing: ${playbook.roles.join(", ")}.`,
  });
});

// =========================================================================
// Live event dashboard -- aggregated status for one company event (polling,
// no websocket/push infra is wired up in this deployment).
// =========================================================================

routerV2.get("/events/:id/dashboard", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [req.params.id])) as any;
  if (!event) return res.status(404).json({ error: "event_not_found" });
  if (event.company_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });

  const roles = (await dbAll("SELECT * FROM roles WHERE event_id = ?", [event.id])) as any[];
  const roleSummaries = await Promise.all(
    roles.map(async (r) => {
      const hires = (await dbAll("SELECT * FROM hires WHERE role_id = ?", [r.id])) as any[];
      const checkedIn = hires.filter((h) => h.status === "checked_in" || h.status === "completed").length;
      const noShow = hires.filter((h) => h.status === "no_show").length;
      return {
        id: r.id,
        title: r.title,
        countNeeded: r.count_needed,
        countHired: hires.filter((h) => h.status !== "no_show").length,
        checkedIn,
        noShow,
        status: r.status,
      };
    })
  );
  const vendorRequests = (await dbAll("SELECT * FROM vendor_requests WHERE event_id = ?", [event.id])) as any[];
  const milestones = (await dbAll("SELECT * FROM payment_milestones WHERE event_id = ? ORDER BY created_at", [
    event.id,
  ])) as any[];

  const totalNeeded = roleSummaries.reduce((s, r) => s + r.countNeeded, 0);
  const totalHired = roleSummaries.reduce((s, r) => s + r.countHired, 0);
  const totalCheckedIn = roleSummaries.reduce((s, r) => s + r.checkedIn, 0);

  res.json({
    event: serializeEvent(event),
    summary: {
      totalNeeded,
      totalHired,
      totalCheckedIn,
      fillPercent: totalNeeded > 0 ? Math.round((totalHired / totalNeeded) * 100) : 0,
      checkinPercent: totalHired > 0 ? Math.round((totalCheckedIn / totalHired) * 100) : 0,
      noShows: roleSummaries.reduce((s, r) => s + r.noShow, 0),
    },
    roles: roleSummaries,
    vendorRequests: vendorRequests.map((v) => ({
      id: v.id,
      vendorId: v.vendor_id,
      status: v.status,
      quoteAmount: v.quote_amount,
    })),
    milestones: milestones.map((m) => ({
      id: m.id,
      label: m.label,
      amount: m.amount,
      status: m.status,
      dueDate: m.due_date,
    })),
  });
});

// =========================================================================
// Escrow / milestone payments -- STATUS TRACKING ONLY. No payment processor
// is connected in this deployment, so "held"/"released" are manual status
// flags a company sets; no money actually moves. Flagged plainly to the
// client in the UI copy, not just here.
// =========================================================================

function serializeMilestone(m: any) {
  return {
    id: m.id,
    eventId: m.event_id,
    label: m.label,
    amount: m.amount,
    status: m.status,
    dueDate: m.due_date,
    releasedAt: m.released_at,
    createdAt: m.created_at,
  };
}

routerV2.get("/events/:id/milestones", requireAuth, async (req: AuthedRequest, res) => {
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [req.params.id])) as any;
  if (!event) return res.status(404).json({ error: "event_not_found" });
  if (event.company_user_id !== req.user!.id && event.client_user_id !== req.user!.id) {
    return res.status(403).json({ error: "forbidden" });
  }
  const rows = (await dbAll("SELECT * FROM payment_milestones WHERE event_id = ? ORDER BY created_at", [
    event.id,
  ])) as any[];
  res.json(rows.map(serializeMilestone));
});

routerV2.post("/events/:id/milestones", requireAuth, async (req: AuthedRequest, res) => {
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [req.params.id])) as any;
  if (!event) return res.status(404).json({ error: "event_not_found" });
  if (event.company_user_id !== req.user!.id && event.client_user_id !== req.user!.id) {
    return res.status(403).json({ error: "forbidden" });
  }
  let body;
  try {
    body = validateBody(req.body, {
      label: { required: true, type: "string", maxLength: 120 },
      amount: { required: true, type: "number", min: 1, max: 1_000_000_000 },
      dueDate: { type: "string", maxLength: 20 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const id = randomUUID();
  await dbRun(
    "INSERT INTO payment_milestones (id, event_id, created_by_user_id, label, amount, due_date) VALUES (?, ?, ?, ?, ?, ?)",
    [id, event.id, req.user!.id, body.label, body.amount, body.dueDate ?? null]
  );
  res.status(201).json(serializeMilestone(await dbGet("SELECT * FROM payment_milestones WHERE id = ?", [id])));
});

routerV2.post("/milestones/:id/status", requireAuth, async (req: AuthedRequest, res) => {
  const milestone = (await dbGet("SELECT * FROM payment_milestones WHERE id = ?", [req.params.id])) as any;
  if (!milestone) return res.status(404).json({ error: "milestone_not_found" });
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [milestone.event_id])) as any;
  if (event.company_user_id !== req.user!.id && event.client_user_id !== req.user!.id) {
    return res.status(403).json({ error: "forbidden" });
  }
  let body;
  try {
    body = validateBody(req.body, {
      status: { required: true, type: "string", oneOf: ["pending", "held", "released"] as const },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const releasedAtExpr = body.status === "released" ? "now()" : "NULL";
  await dbRun(`UPDATE payment_milestones SET status = ?, released_at = ${releasedAtExpr} WHERE id = ?`, [
    body.status,
    milestone.id,
  ]);
  if (body.status === "released") {
    const otherParty = req.user!.id === event.company_user_id ? event.client_user_id : event.company_user_id;
    if (otherParty) {
      notify(otherParty, "milestone_released", `Milestone "${milestone.label}" was marked released.`, {
        type: "event",
        id: event.id,
      });
    }
  }
  res.json({
    ok: true,
    milestone: serializeMilestone(await dbGet("SELECT * FROM payment_milestones WHERE id = ?", [milestone.id])),
  });
});
