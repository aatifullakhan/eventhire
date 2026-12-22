import { Router } from "express";
import { randomUUID } from "crypto";
import { dbGet, dbAll, dbRun } from "./db";
import { requireAuth, requireRole, optionalAuth, AuthedRequest } from "./auth";
import { validateBody, sendValidationError, ValidationError, parsePagination } from "./validate";
import { notify, serializeNotification } from "./notify";

export const router = Router();

// ---------- Serializers ----------

/**
 * Whether `viewerId` has earned the right to see `profileUserId`'s raw
 * email/phone. This is the fix for a real production data leak: these
 * profile serializers used to return email+phone unconditionally, so
 * *any* viewer -- including a fully anonymous one hitting the public
 * GET /companies/:id or GET /volunteers/:id routes, or anyone browsing
 * the public volunteer list -- got a stranger's contact details with no
 * relationship between them at all.
 *
 * Contact info is now only included when:
 *  - the viewer is looking at their own profile, or
 *  - there's an actual accepted/confirmed engagement between them: an
 *    accepted bid (client <-> company), a hire record of any status (that
 *    table is only ever populated once an application/offer is accepted,
 *    so any row there means a real confirmed engagement), or a direct
 *    hire (client <-> volunteer, created only once a direct offer is
 *    accepted -- see POST /offers/:id/respond).
 *
 * This deliberately does NOT look at pending bids/applications/direct
 * offers -- a pending request is not a reason to hand over someone's
 * phone number.
 */
async function viewerCanSeeContact(viewerId: string | undefined, profileUserId: string): Promise<boolean> {
  if (!viewerId) return false;
  if (viewerId === profileUserId) return true;

  const acceptedBid = await dbGet(
    `SELECT 1 FROM bids b
     JOIN event_requests er ON er.id = b.request_id
     WHERE b.status = 'accepted'
       AND ((b.company_user_id = ? AND er.client_user_id = ?) OR (b.company_user_id = ? AND er.client_user_id = ?))
     LIMIT 1`,
    [profileUserId, viewerId, viewerId, profileUserId]
  );
  if (acceptedBid) return true;

  const hire = await dbGet(
    `SELECT 1 FROM hires h
     JOIN roles r ON r.id = h.role_id
     JOIN events e ON e.id = r.event_id
     WHERE (h.volunteer_user_id = ? AND e.company_user_id = ?) OR (h.volunteer_user_id = ? AND e.company_user_id = ?)
     LIMIT 1`,
    [profileUserId, viewerId, viewerId, profileUserId]
  );
  if (hire) return true;

  const directHire = await dbGet(
    `SELECT 1 FROM direct_hires
     WHERE (volunteer_user_id = ? AND client_user_id = ?) OR (volunteer_user_id = ? AND client_user_id = ?)
     LIMIT 1`,
    [profileUserId, viewerId, viewerId, profileUserId]
  );
  return !!directHire;
}

async function serializeCompanyProfile(userId: string, viewerId?: string) {
  const u = (await dbGet("SELECT id, name, email, phone, created_at FROM users WHERE id = ?", [userId])) as any;
  const c = (await dbGet("SELECT * FROM companies WHERE user_id = ?", [userId])) as any;
  if (!u || !c) return null;
  const includeContact = await viewerCanSeeContact(viewerId, userId);
  return {
    id: u.id,
    name: u.name,
    ...(includeContact ? { email: u.email, phone: u.phone } : {}),
    companyName: c.company_name,
    bio: c.bio,
    services: c.services ? c.services.split(",").filter(Boolean) : [],
    city: c.city,
    verified: !!c.verified || c.verification_status === "verified",
    verificationStatus: c.verification_status || "none",
    rating: c.rating_count > 0 ? Math.round((c.rating_sum / c.rating_count) * 10) / 10 : null,
    ratingCount: c.rating_count,
    memberSince: u.created_at,
  };
}

async function serializeVolunteerProfile(userId: string, viewerId?: string) {
  const u = (await dbGet("SELECT id, name, email, phone, created_at FROM users WHERE id = ?", [userId])) as any;
  const v = (await dbGet("SELECT * FROM volunteers WHERE user_id = ?", [userId])) as any;
  if (!u || !v) return null;
  const includeContact = await viewerCanSeeContact(viewerId, userId);
  const experience = (await dbAll(
    `SELECT h.id as hireId, h.completed_at, h.checkin_photo, r.title, e.name as eventName, e.event_type, e.event_date,
            c.company_name,
            rv.rating as ratingGiven, rv.comment as ratingComment
     FROM hires h
     JOIN roles r ON r.id = h.role_id
     JOIN events e ON e.id = r.event_id
     JOIN companies c ON c.user_id = e.company_user_id
     LEFT JOIN reviews rv ON rv.hire_id = h.id AND rv.to_user_id = h.volunteer_user_id
     WHERE h.volunteer_user_id = ? AND h.status = 'completed'
     ORDER BY h.completed_at DESC`,
    [userId]
  )) as any[];
  const directExperience = (await dbAll(
    `SELECT dh.id as hireId, dh.completed_at, dh.checkin_photo, dh.title, dh.event_name as eventName, dh.work_date as event_date,
            u2.name as clientName,
            rv.rating as ratingGiven, rv.comment as ratingComment
     FROM direct_hires dh
     JOIN users u2 ON u2.id = dh.client_user_id
     LEFT JOIN direct_reviews rv ON rv.direct_hire_id = dh.id AND rv.to_user_id = dh.volunteer_user_id
     WHERE dh.volunteer_user_id = ? AND dh.status = 'completed'
     ORDER BY dh.completed_at DESC`,
    [userId]
  )) as any[];
  const combinedExperience = [
    ...experience.map((x) => ({
      hireId: x.hireId,
      role: x.title,
      eventName: x.eventName,
      eventType: x.event_type,
      eventDate: x.event_date,
      company: x.company_name,
      completedAt: x.completed_at,
      checkinPhoto: x.checkin_photo,
      ratingGiven: x.ratingGiven ?? null,
      ratingComment: x.ratingComment ?? "",
      direct: false,
    })),
    ...directExperience.map((x) => ({
      hireId: x.hireId,
      role: x.title,
      eventName: x.eventName,
      eventType: "Direct hire",
      eventDate: x.event_date,
      company: x.clientName,
      completedAt: x.completed_at,
      checkinPhoto: x.checkin_photo,
      ratingGiven: x.ratingGiven ?? null,
      ratingComment: x.ratingComment ?? "",
      direct: true,
    })),
  ].sort((a, b) => (b.completedAt ?? "").toString().localeCompare((a.completedAt ?? "").toString()));
  return {
    id: u.id,
    name: u.name,
    ...(includeContact ? { email: u.email, phone: u.phone } : {}),
    bio: v.bio,
    skills: v.skills ? v.skills.split(",").filter(Boolean) : [],
    languages: v.languages ? v.languages.split(",").filter(Boolean) : [],
    certifications: v.certifications ? v.certifications.split(",").filter(Boolean) : [],
    city: v.city,
    idVerified: !!v.id_verified || v.id_verification_status === "verified",
    idVerificationStatus: v.id_verification_status || "none",
    profilePhoto: v.profile_photo,
    rating: v.rating_count > 0 ? Math.round((v.rating_sum / v.rating_count) * 10) / 10 : null,
    ratingCount: v.rating_count,
    memberSince: u.created_at,
    experience: combinedExperience,
  };
}

function serializeRequest(r: any) {
  return {
    id: r.id,
    clientUserId: r.client_user_id,
    eventType: r.event_type,
    city: r.city,
    preferredDate: r.preferred_date,
    guestCount: r.guest_count,
    budgetRange: r.budget_range,
    details: r.details,
    status: r.status,
    createdAt: r.created_at,
  };
}

async function serializeBid(b: any, viewerId?: string) {
  const company = await serializeCompanyProfile(b.company_user_id, viewerId);
  return {
    id: b.id,
    requestId: b.request_id,
    companyUserId: b.company_user_id,
    company,
    message: b.message,
    quoteAmount: b.quote_amount,
    status: b.status,
    createdAt: b.created_at,
  };
}

function serializeEvent(e: any) {
  return {
    id: e.id,
    requestId: e.request_id,
    companyUserId: e.company_user_id,
    clientUserId: e.client_user_id,
    name: e.name,
    eventType: e.event_type,
    city: e.city,
    eventDate: e.event_date,
    status: e.status,
    createdAt: e.created_at,
  };
}

async function serializeRole(r: any) {
  const countHired = (await dbGet("SELECT COUNT(*) as c FROM hires WHERE role_id = ? AND status != 'no_show'", [
    r.id,
  ])) as any;
  return {
    id: r.id,
    eventId: r.event_id,
    title: r.title,
    description: r.description,
    countNeeded: r.count_needed,
    countHired: Number(countHired.c),
    payAmount: r.pay_amount,
    payUnit: r.pay_unit,
    workDate: r.work_date,
    status: r.status,
    createdAt: r.created_at,
  };
}

async function serializeRoleWithEvent(r: any, viewerId?: string) {
  const base = await serializeRole(r);
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [r.event_id])) as any;
  const company = await serializeCompanyProfile(event.company_user_id, viewerId);
  return { ...base, event: serializeEvent(event), company };
}

async function serializeApplication(a: any, viewerId?: string) {
  return {
    id: a.id,
    roleId: a.role_id,
    volunteerUserId: a.volunteer_user_id,
    volunteer: await serializeVolunteerProfile(a.volunteer_user_id, viewerId),
    message: a.message,
    status: a.status,
    createdAt: a.created_at,
  };
}

async function serializeHire(h: any, viewerId?: string) {
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [h.role_id])) as any;
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  return {
    id: h.id,
    roleId: h.role_id,
    role: { id: role.id, title: role.title, payAmount: role.pay_amount, payUnit: role.pay_unit, workDate: role.work_date },
    event: serializeEvent(event),
    company: await serializeCompanyProfile(event.company_user_id, viewerId),
    volunteerUserId: h.volunteer_user_id,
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
  };
}

async function serializeMessage(m: any) {
  const sender = (await dbGet("SELECT id, name, role FROM users WHERE id = ?", [m.from_user_id])) as any;
  return {
    id: m.id,
    contextType: m.context_type,
    contextId: m.context_id,
    fromUserId: m.from_user_id,
    fromName: sender?.name ?? "Unknown",
    fromRole: sender?.role ?? null,
    body: m.body,
    createdAt: m.created_at,
  };
}

// ---------- Client ----------

router.post("/requests", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  let body;
  try {
    body = validateBody(req.body, {
      eventType: { required: true, type: "string", maxLength: 60 },
      city: { required: true, type: "string", maxLength: 80 },
      preferredDate: { type: "string", maxLength: 20 },
      guestCount: { type: "number", min: 0, max: 1_000_000 },
      budgetRange: { type: "string", maxLength: 60 },
      details: { type: "string", maxLength: 4000 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const id = randomUUID();
  await dbRun(
    `INSERT INTO event_requests (id, client_user_id, event_type, city, preferred_date, guest_count, budget_range, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      req.user!.id,
      body.eventType,
      body.city,
      body.preferredDate ?? null,
      body.guestCount ?? null,
      body.budgetRange ?? null,
      body.details ?? null,
    ]
  );
  res.status(201).json(serializeRequest(await dbGet("SELECT * FROM event_requests WHERE id = ?", [id])));
});

router.get("/requests/mine", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  const { limit, offset } = parsePagination(req.query);
  const total = ((await dbGet("SELECT COUNT(*) as c FROM event_requests WHERE client_user_id = ?", [req.user!.id])) as any)
    .c;
  const rows = (await dbAll(
    "SELECT * FROM event_requests WHERE client_user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
    [req.user!.id, limit, offset]
  )) as any[];
  const withBids = await Promise.all(
    rows.map(async (r) => ({
      ...serializeRequest(r),
      bids: await Promise.all(
        ((await dbAll("SELECT * FROM bids WHERE request_id = ? ORDER BY created_at", [r.id])) as any[]).map((b) =>
          serializeBid(b, req.user!.id)
        )
      ),
    }))
  );
  res.json({ items: withBids, total, limit, offset });
});

router.post("/bids/:id/accept", requireAuth, requireRole("client"), async (req: AuthedRequest, res) => {
  const bid = (await dbGet("SELECT * FROM bids WHERE id = ?", [req.params.id])) as any;
  if (!bid) return res.status(404).json({ error: "bid_not_found" });
  const request = (await dbGet("SELECT * FROM event_requests WHERE id = ?", [bid.request_id])) as any;
  if (!request || request.client_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  if (request.status !== "open") return res.status(409).json({ error: "already_awarded" });

  await dbRun("UPDATE bids SET status = 'accepted' WHERE id = ?", [bid.id]);
  await dbRun("UPDATE bids SET status = 'rejected' WHERE request_id = ? AND id != ?", [request.id, bid.id]);
  await dbRun("UPDATE event_requests SET status = 'awarded' WHERE id = ?", [request.id]);

  const eventId = randomUUID();
  await dbRun(
    `INSERT INTO events (id, request_id, company_user_id, client_user_id, name, event_type, city, event_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      eventId,
      request.id,
      bid.company_user_id,
      request.client_user_id,
      `${request.event_type} in ${request.city}`,
      request.event_type,
      request.city,
      request.preferred_date,
    ]
  );

  notify(bid.company_user_id, "bid_accepted", `Your proposal for ${request.event_type} in ${request.city} was accepted.`, {
    type: "event",
    id: eventId,
  });

  res.json({ ok: true, event: serializeEvent(await dbGet("SELECT * FROM events WHERE id = ?", [eventId])) });
});

// ---------- Company ----------

router.get("/requests/open", requireAuth, requireRole("company"), async (req, res) => {
  const { limit, offset } = parsePagination(req.query);
  const { city, eventType } = req.query as Record<string, string | undefined>;
  const clauses = ["status = 'open'"];
  const params: any[] = [];
  if (city) {
    clauses.push("city LIKE ?");
    params.push(`%${city}%`);
  }
  if (eventType) {
    clauses.push("event_type = ?");
    params.push(eventType);
  }
  const where = clauses.join(" AND ");
  const total = ((await dbGet(`SELECT COUNT(*) as c FROM event_requests WHERE ${where}`, [...params])) as any).c;
  const rows = (await dbAll(`SELECT * FROM event_requests WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [
    ...params,
    limit,
    offset,
  ])) as any[];
  res.json({ items: rows.map(serializeRequest), total, limit, offset });
});

router.post("/requests/:id/bids", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const request = (await dbGet("SELECT * FROM event_requests WHERE id = ?", [req.params.id])) as any;
  if (!request) return res.status(404).json({ error: "request_not_found" });
  if (request.status !== "open") return res.status(409).json({ error: "request_not_open" });
  let body;
  try {
    body = validateBody(req.body, {
      message: { type: "string", maxLength: 2000 },
      quoteAmount: { type: "number", min: 0, max: 1_000_000_000 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const id = randomUUID();
  await dbRun("INSERT INTO bids (id, request_id, company_user_id, message, quote_amount) VALUES (?, ?, ?, ?, ?)", [
    id,
    req.params.id,
    req.user!.id,
    body.message ?? "",
    body.quoteAmount ?? null,
  ]);
  notify(request.client_user_id, "bid_received", `A company submitted a proposal for your ${request.event_type} request.`, {
    type: "request",
    id: request.id,
  });
  res.status(201).json(await serializeBid(await dbGet("SELECT * FROM bids WHERE id = ?", [id]), req.user!.id));
});

router.get("/companies/me/events", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const rows = (await dbAll("SELECT * FROM events WHERE company_user_id = ? ORDER BY created_at DESC", [
    req.user!.id,
  ])) as any[];
  res.json(rows.map(serializeEvent));
});

// A company can also create an event directly, with no client request behind it
// (e.g. its own internal corporate offsite), so it still has somewhere to post roles.
router.post("/events", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  let body;
  try {
    body = validateBody(req.body, {
      name: { required: true, type: "string", maxLength: 120 },
      eventType: { required: true, type: "string", maxLength: 60 },
      city: { required: true, type: "string", maxLength: 80 },
      eventDate: { type: "string", maxLength: 20 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const id = randomUUID();
  await dbRun("INSERT INTO events (id, company_user_id, name, event_type, city, event_date) VALUES (?, ?, ?, ?, ?, ?)", [
    id,
    req.user!.id,
    body.name,
    body.eventType,
    body.city,
    body.eventDate ?? null,
  ]);
  res.status(201).json(serializeEvent(await dbGet("SELECT * FROM events WHERE id = ?", [id])));
});

router.post("/events/:id/roles", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [req.params.id])) as any;
  if (!event) return res.status(404).json({ error: "event_not_found" });
  if (event.company_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  let body;
  try {
    body = validateBody(req.body, {
      title: { required: true, type: "string", maxLength: 120 },
      description: { type: "string", maxLength: 2000 },
      countNeeded: { type: "number", min: 1, max: 10000 },
      payAmount: { type: "number", min: 0, max: 1_000_000_000 },
      payUnit: { type: "string", oneOf: ["per_event", "per_day", "per_hour"] as const },
      workDate: { type: "string", maxLength: 20 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const id = randomUUID();
  await dbRun(
    `INSERT INTO roles (id, event_id, title, description, count_needed, pay_amount, pay_unit, work_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      event.id,
      body.title,
      body.description ?? "",
      body.countNeeded ?? 1,
      body.payAmount ?? null,
      body.payUnit ?? "per_event",
      body.workDate ?? null,
    ]
  );
  res.status(201).json(await serializeRoleWithEvent(await dbGet("SELECT * FROM roles WHERE id = ?", [id]), req.user!.id));
});

router.get("/events/:id/roles", requireAuth, async (req: AuthedRequest, res) => {
  const rows = (await dbAll("SELECT * FROM roles WHERE event_id = ? ORDER BY created_at DESC", [req.params.id])) as any[];
  res.json(await Promise.all(rows.map((r) => serializeRoleWithEvent(r, req.user!.id))));
});

router.get("/roles/:id/applications", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [req.params.id])) as any;
  if (!role) return res.status(404).json({ error: "role_not_found" });
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  if (event.company_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  const rows = (await dbAll("SELECT * FROM applications WHERE role_id = ? ORDER BY created_at", [
    req.params.id,
  ])) as any[];
  res.json(await Promise.all(rows.map((a) => serializeApplication(a, req.user!.id))));
});

router.post("/applications/:id/accept", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const app = (await dbGet("SELECT * FROM applications WHERE id = ?", [req.params.id])) as any;
  if (!app) return res.status(404).json({ error: "application_not_found" });
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [app.role_id])) as any;
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  if (event.company_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  if (app.status !== "pending") return res.status(409).json({ error: "already_decided" });

  await dbRun("UPDATE applications SET status = 'accepted' WHERE id = ?", [app.id]);
  const hireId = randomUUID();
  await dbRun("INSERT INTO hires (id, role_id, application_id, volunteer_user_id) VALUES (?, ?, ?, ?)", [
    hireId,
    role.id,
    app.id,
    app.volunteer_user_id,
  ]);

  const hiredCount = ((await dbGet("SELECT COUNT(*) as c FROM hires WHERE role_id = ?", [role.id])) as any).c;
  if (hiredCount >= role.count_needed) {
    await dbRun("UPDATE roles SET status = 'closed' WHERE id = ?", [role.id]);
  }

  notify(app.volunteer_user_id, "application_accepted", `You were hired for "${role.title}".`, {
    type: "hire",
    id: hireId,
  });

  res.json({ ok: true, hire: await serializeHire(await dbGet("SELECT * FROM hires WHERE id = ?", [hireId]), req.user!.id) });
});

router.post("/applications/:id/reject", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const app = (await dbGet("SELECT * FROM applications WHERE id = ?", [req.params.id])) as any;
  if (!app) return res.status(404).json({ error: "application_not_found" });
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [app.role_id])) as any;
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  if (event.company_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  await dbRun("UPDATE applications SET status = 'rejected' WHERE id = ?", [app.id]);
  notify(app.volunteer_user_id, "application_rejected", `Your application for "${role.title}" wasn't selected this time.`, {
    type: "role",
    id: role.id,
  });
  res.json({ ok: true });
});

router.get("/companies/me/hires", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const { limit, offset } = parsePagination(req.query);
  const total = (
    (await dbGet(
      `SELECT COUNT(*) as c FROM hires h JOIN roles r ON r.id = h.role_id JOIN events e ON e.id = r.event_id WHERE e.company_user_id = ?`,
      [req.user!.id]
    )) as any
  ).c;
  const rows = (await dbAll(
    `SELECT h.* FROM hires h
     JOIN roles r ON r.id = h.role_id
     JOIN events e ON e.id = r.event_id
     WHERE e.company_user_id = ?
     ORDER BY h.created_at DESC LIMIT ? OFFSET ?`,
    [req.user!.id, limit, offset]
  )) as any[];
  res.json({ items: await Promise.all(rows.map((h) => serializeHire(h, req.user!.id))), total, limit, offset });
});

router.post("/hires/:id/complete", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [hire.role_id])) as any;
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  if (event.company_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  if (hire.status !== "checked_in") return res.status(409).json({ error: "not_checked_in" });
  await dbRun("UPDATE hires SET status = 'completed', completed_at = now() WHERE id = ?", [hire.id]);
  notify(hire.volunteer_user_id, "hire_completed", `"${role.title}" was marked complete. Leave a review when ready.`, {
    type: "hire",
    id: hire.id,
  });
  res.json({ ok: true, hire: await serializeHire(await dbGet("SELECT * FROM hires WHERE id = ?", [hire.id]), req.user!.id) });
});

// A company marks a hired volunteer as a no-show -- e.g. they never checked in on the day.
router.post("/hires/:id/no-show", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [hire.role_id])) as any;
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  if (event.company_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  if (hire.status === "completed" || hire.status === "no_show") {
    return res.status(409).json({ error: "cannot_mark_no_show" });
  }
  let body;
  try {
    body = validateBody(req.body, { reason: { type: "string", maxLength: 1000 } } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  await dbRun("UPDATE hires SET status = 'no_show', no_show_reason = ? WHERE id = ?", [body.reason ?? null, hire.id]);
  notify(hire.volunteer_user_id, "no_show", `You were marked as a no-show for "${role.title}".`, {
    type: "hire",
    id: hire.id,
  });
  res.json({ ok: true, hire: await serializeHire(await dbGet("SELECT * FROM hires WHERE id = ?", [hire.id]), req.user!.id) });
});

// Either side (company or the hired volunteer) can flag an issue on a hire for review.
router.post("/hires/:id/dispute", requireAuth, async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [hire.role_id])) as any;
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  const isCompany = req.user!.role === "company" && event.company_user_id === req.user!.id;
  const isVolunteer = req.user!.role === "volunteer" && hire.volunteer_user_id === req.user!.id;
  if (!isCompany && !isVolunteer) return res.status(403).json({ error: "forbidden" });
  let body;
  try {
    body = validateBody(req.body, { reason: { required: true, type: "string", maxLength: 1000 } } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  await dbRun(
    "UPDATE hires SET dispute_reason = ?, dispute_raised_by = ?, dispute_raised_at = now(), dispute_resolved_at = NULL WHERE id = ?",
    [body.reason, req.user!.id, hire.id]
  );
  const otherPartyId = isCompany ? hire.volunteer_user_id : event.company_user_id;
  notify(otherPartyId, "dispute_raised", `An issue was raised on "${role.title}" -- take a look.`, {
    type: "hire",
    id: hire.id,
  });
  res.json({ ok: true, hire: await serializeHire(await dbGet("SELECT * FROM hires WHERE id = ?", [hire.id]), req.user!.id) });
});

router.post("/hires/:id/dispute/resolve", requireAuth, async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [hire.role_id])) as any;
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  const isCompany = req.user!.role === "company" && event.company_user_id === req.user!.id;
  const isVolunteer = req.user!.role === "volunteer" && hire.volunteer_user_id === req.user!.id;
  if (!isCompany && !isVolunteer) return res.status(403).json({ error: "forbidden" });
  if (!hire.dispute_reason) return res.status(409).json({ error: "no_dispute_open" });
  await dbRun("UPDATE hires SET dispute_resolved_at = now() WHERE id = ?", [hire.id]);
  res.json({ ok: true, hire: await serializeHire(await dbGet("SELECT * FROM hires WHERE id = ?", [hire.id]), req.user!.id) });
});

// ---------- Volunteer ----------

router.get("/roles/open", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const { limit, offset } = parsePagination(req.query);
  const { city, minPay, maxPay } = req.query as Record<string, string | undefined>;
  const clauses = ["status = 'open'"];
  const params: any[] = [];
  if (city) {
    clauses.push("event_id IN (SELECT id FROM events WHERE city LIKE ?)");
    params.push(`%${city}%`);
  }
  if (minPay) {
    clauses.push("pay_amount >= ?");
    params.push(Number(minPay));
  }
  if (maxPay) {
    clauses.push("pay_amount <= ?");
    params.push(Number(maxPay));
  }
  const where = clauses.join(" AND ");
  const total = ((await dbGet(`SELECT COUNT(*) as c FROM roles WHERE ${where}`, [...params])) as any).c;
  const rows = (await dbAll(`SELECT * FROM roles WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [
    ...params,
    limit,
    offset,
  ])) as any[];
  res.json({ items: await Promise.all(rows.map((r) => serializeRoleWithEvent(r, req.user!.id))), total, limit, offset });
});

router.post("/roles/:id/apply", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [req.params.id])) as any;
  if (!role) return res.status(404).json({ error: "role_not_found" });
  if (role.status !== "open") return res.status(409).json({ error: "role_not_open" });
  const existing = await dbGet("SELECT id FROM applications WHERE role_id = ? AND volunteer_user_id = ?", [
    req.params.id,
    req.user!.id,
  ]);
  if (existing) return res.status(409).json({ error: "already_applied" });
  let body;
  try {
    body = validateBody(req.body, { message: { type: "string", maxLength: 2000 } } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const id = randomUUID();
  await dbRun("INSERT INTO applications (id, role_id, volunteer_user_id, message) VALUES (?, ?, ?, ?)", [
    id,
    req.params.id,
    req.user!.id,
    body.message ?? "",
  ]);
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  notify(event.company_user_id, "application_received", `A volunteer applied for "${role.title}".`, {
    type: "role",
    id: role.id,
  });
  res.status(201).json(await serializeApplication(await dbGet("SELECT * FROM applications WHERE id = ?", [id]), req.user!.id));
});

router.get("/volunteers/me/applications", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const { limit, offset } = parsePagination(req.query);
  const total = ((await dbGet("SELECT COUNT(*) as c FROM applications WHERE volunteer_user_id = ?", [
    req.user!.id,
  ])) as any).c;
  const rows = (await dbAll(
    "SELECT * FROM applications WHERE volunteer_user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
    [req.user!.id, limit, offset]
  )) as any[];
  res.json({
    items: await Promise.all(
      rows.map(async (a) => ({
        ...(await serializeApplication(a, req.user!.id)),
        roleDetail: await serializeRoleWithEvent(await dbGet("SELECT * FROM roles WHERE id = ?", [a.role_id]), req.user!.id),
      }))
    ),
    total,
    limit,
    offset,
  });
});

router.get("/volunteers/me/hires", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const { limit, offset } = parsePagination(req.query);
  const total = ((await dbGet("SELECT COUNT(*) as c FROM hires WHERE volunteer_user_id = ?", [req.user!.id])) as any).c;
  const rows = (await dbAll("SELECT * FROM hires WHERE volunteer_user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?", [
    req.user!.id,
    limit,
    offset,
  ])) as any[];
  res.json({ items: await Promise.all(rows.map((h) => serializeHire(h, req.user!.id))), total, limit, offset });
});

router.post("/hires/:id/checkin", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const hire = (await dbGet("SELECT * FROM hires WHERE id = ?", [req.params.id])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  if (hire.volunteer_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
  if (hire.status !== "hired") return res.status(409).json({ error: "already_checked_in" });
  const { photo } = req.body;
  if (!photo) return res.status(400).json({ error: "photo_required" });
  await dbRun("UPDATE hires SET status = 'checked_in', checkin_photo = ?, checkin_at = now() WHERE id = ?", [
    photo,
    hire.id,
  ]);
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [hire.role_id])) as any;
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;
  notify(event.company_user_id, "checked_in", `A volunteer checked in for "${role.title}".`, { type: "hire", id: hire.id });
  res.json({ ok: true, hire: await serializeHire(await dbGet("SELECT * FROM hires WHERE id = ?", [hire.id]), req.user!.id) });
});

router.post("/volunteers/me/photo", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  const { photo } = req.body;
  if (!photo) return res.status(400).json({ error: "photo_required" });
  await dbRun("UPDATE volunteers SET profile_photo = ? WHERE user_id = ?", [photo, req.user!.id]);
  res.json({ ok: true, profile: await serializeVolunteerProfile(req.user!.id, req.user!.id) });
});

// A volunteer submits an ID document for review -- moves them into the review queue.
router.post("/volunteers/me/verification", requireAuth, requireRole("volunteer"), async (req: AuthedRequest, res) => {
  let body;
  try {
    body = validateBody(req.body, {
      docType: { required: true, type: "string", maxLength: 40 },
      docNumber: { required: true, type: "string", maxLength: 60 },
      docPhoto: { required: true, type: "string", maxLength: 10_000_000 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  await dbRun(
    "UPDATE volunteers SET id_doc_type = ?, id_doc_number = ?, id_doc_photo = ?, id_verification_status = 'pending' WHERE user_id = ?",
    [body.docType, body.docNumber, body.docPhoto, req.user!.id]
  );
  res.json({ ok: true, profile: await serializeVolunteerProfile(req.user!.id, req.user!.id) });
});

// A company submits its registration details for verification.
router.post("/companies/me/verification", requireAuth, requireRole("company"), async (req: AuthedRequest, res) => {
  let body;
  try {
    body = validateBody(req.body, {
      note: { required: true, type: "string", maxLength: 2000 },
      docPhoto: { type: "string", maxLength: 10_000_000 },
    } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  await dbRun(
    "UPDATE companies SET verification_note = ?, verification_doc = ?, verification_status = 'pending' WHERE user_id = ?",
    [body.note, body.docPhoto ?? null, req.user!.id]
  );
  res.json({ ok: true, profile: await serializeCompanyProfile(req.user!.id, req.user!.id) });
});

// ---------- Reviews (either side, after a hire is complete) ----------

router.post("/reviews", requireAuth, async (req: AuthedRequest, res) => {
  const { hireId, rating, comment } = req.body;
  if (!hireId || !rating || rating < 1 || rating > 5) return res.status(400).json({ error: "invalid_body" });
  const hire = (await dbGet("SELECT * FROM hires WHERE id = ?", [hireId])) as any;
  if (!hire) return res.status(404).json({ error: "hire_not_found" });
  const role = (await dbGet("SELECT * FROM roles WHERE id = ?", [hire.role_id])) as any;
  const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role.event_id])) as any;

  let toUserId: string;
  if (req.user!.role === "company") {
    if (event.company_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
    toUserId = hire.volunteer_user_id;
  } else if (req.user!.role === "volunteer") {
    if (hire.volunteer_user_id !== req.user!.id) return res.status(403).json({ error: "forbidden" });
    toUserId = event.company_user_id;
  } else {
    return res.status(403).json({ error: "forbidden" });
  }

  const existing = await dbGet("SELECT id FROM reviews WHERE hire_id = ? AND from_user_id = ?", [hireId, req.user!.id]);
  if (existing) return res.status(409).json({ error: "already_reviewed" });

  const id = randomUUID();
  await dbRun("INSERT INTO reviews (id, hire_id, from_user_id, to_user_id, rating, comment) VALUES (?, ?, ?, ?, ?, ?)", [
    id,
    hireId,
    req.user!.id,
    toUserId,
    rating,
    comment ?? "",
  ]);

  if (req.user!.role === "company") {
    await dbRun("UPDATE volunteers SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE user_id = ?", [
      rating,
      toUserId,
    ]);
  } else {
    await dbRun("UPDATE companies SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE user_id = ?", [
      rating,
      toUserId,
    ]);
  }

  res.status(201).json({ ok: true });
});

// ---------- Public profiles ----------
// These routes are intentionally public (no requireAuth) -- anyone should
// be able to view a company's or volunteer's profile to decide whether to
// work with them. optionalAuth just lets the serializer know *who*, if
// anyone, is asking, so it can decide whether contact info (email/phone)
// should be included -- see viewerCanSeeContact above. An anonymous
// visitor, or one with no real relationship to this profile, never gets
// email/phone back, regardless of what's rendered in the frontend.

router.get("/companies/:id", optionalAuth, async (req: AuthedRequest, res) => {
  const profile = await serializeCompanyProfile(String(req.params.id), req.user?.id);
  if (!profile) return res.status(404).json({ error: "not_found" });
  res.json(profile);
});

router.get("/volunteers/:id", optionalAuth, async (req: AuthedRequest, res) => {
  const profile = await serializeVolunteerProfile(String(req.params.id), req.user?.id);
  if (!profile) return res.status(404).json({ error: "not_found" });
  res.json(profile);
});

router.get("/companies", optionalAuth, async (req: AuthedRequest, res) => {
  const rows = (await dbAll("SELECT user_id FROM companies")) as any[];
  res.json(await Promise.all(rows.map((r) => serializeCompanyProfile(r.user_id, req.user?.id))));
});

// ---------- Messaging (on a bid thread or an application thread) ----------

async function canAccessMessageThread(userId: string, role: string, contextType: "bid" | "application", contextId: string) {
  if (contextType === "bid") {
    const bid = (await dbGet("SELECT * FROM bids WHERE id = ?", [contextId])) as any;
    if (!bid) return false;
    const request = (await dbGet("SELECT * FROM event_requests WHERE id = ?", [bid.request_id])) as any;
    return bid.company_user_id === userId || request?.client_user_id === userId;
  } else {
    const app = (await dbGet("SELECT * FROM applications WHERE id = ?", [contextId])) as any;
    if (!app) return false;
    if (app.volunteer_user_id === userId) return true;
    const role_ = (await dbGet("SELECT * FROM roles WHERE id = ?", [app.role_id])) as any;
    const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role_.event_id])) as any;
    return event?.company_user_id === userId;
  }
}

async function otherPartyForThread(
  contextType: "bid" | "application",
  contextId: string,
  senderId: string
): Promise<string | null> {
  if (contextType === "bid") {
    const bid = (await dbGet("SELECT * FROM bids WHERE id = ?", [contextId])) as any;
    const request = (await dbGet("SELECT * FROM event_requests WHERE id = ?", [bid.request_id])) as any;
    return senderId === bid.company_user_id ? request?.client_user_id ?? null : bid.company_user_id;
  } else {
    const app = (await dbGet("SELECT * FROM applications WHERE id = ?", [contextId])) as any;
    const role_ = (await dbGet("SELECT * FROM roles WHERE id = ?", [app.role_id])) as any;
    const event = (await dbGet("SELECT * FROM events WHERE id = ?", [role_.event_id])) as any;
    return senderId === app.volunteer_user_id ? event?.company_user_id ?? null : app.volunteer_user_id;
  }
}

router.get("/messages/:contextType/:contextId", requireAuth, async (req: AuthedRequest, res) => {
  const contextType = req.params.contextType as "bid" | "application";
  const contextId = String(req.params.contextId);
  if (contextType !== "bid" && contextType !== "application") return res.status(400).json({ error: "invalid_context" });
  if (!(await canAccessMessageThread(req.user!.id, req.user!.role, contextType, contextId))) {
    return res.status(403).json({ error: "forbidden" });
  }
  const rows = (await dbAll("SELECT * FROM messages WHERE context_type = ? AND context_id = ? ORDER BY created_at", [
    contextType,
    contextId,
  ])) as any[];
  res.json(await Promise.all(rows.map(serializeMessage)));
});

router.post("/messages/:contextType/:contextId", requireAuth, async (req: AuthedRequest, res) => {
  const contextType = req.params.contextType as "bid" | "application";
  const contextId = String(req.params.contextId);
  if (contextType !== "bid" && contextType !== "application") return res.status(400).json({ error: "invalid_context" });
  if (!(await canAccessMessageThread(req.user!.id, req.user!.role, contextType, contextId))) {
    return res.status(403).json({ error: "forbidden" });
  }
  let body: { body: string };
  try {
    body = validateBody<{ body: string }>(req.body, { body: { required: true, type: "string", maxLength: 4000 } } as const);
  } catch (e) {
    if (e instanceof ValidationError) return sendValidationError(res, e);
    throw e;
  }
  const id = randomUUID();
  await dbRun("INSERT INTO messages (id, context_type, context_id, from_user_id, body) VALUES (?, ?, ?, ?, ?)", [
    id,
    contextType,
    contextId,
    req.user!.id,
    body.body,
  ]);

  const otherParty = await otherPartyForThread(contextType, contextId, req.user!.id);
  if (otherParty) {
    notify(otherParty, "new_message", `New message: "${body.body.slice(0, 80)}"`, { type: contextType, id: contextId });
  }

  res.status(201).json(await serializeMessage(await dbGet("SELECT * FROM messages WHERE id = ?", [id])));
});

// ---------- Notifications ----------

router.get("/notifications", requireAuth, async (req: AuthedRequest, res) => {
  const { limit, offset } = parsePagination(req.query, 30, 100);
  const unread = (
    (await dbGet("SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND read_at IS NULL", [req.user!.id])) as any
  ).c;
  const rows = (await dbAll("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?", [
    req.user!.id,
    limit,
    offset,
  ])) as any[];
  res.json({ items: rows.map(serializeNotification), unread, limit, offset });
});

router.post("/notifications/:id/read", requireAuth, async (req: AuthedRequest, res) => {
  await dbRun("UPDATE notifications SET read_at = now() WHERE id = ? AND user_id = ?", [req.params.id, req.user!.id]);
  res.json({ ok: true });
});

router.post("/notifications/read-all", requireAuth, async (req: AuthedRequest, res) => {
  await dbRun("UPDATE notifications SET read_at = now() WHERE user_id = ? AND read_at IS NULL", [req.user!.id]);
  res.json({ ok: true });
});

export { serializeCompanyProfile, serializeVolunteerProfile, serializeEvent, serializeRole, serializeRoleWithEvent };
