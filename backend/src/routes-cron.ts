import { Router } from "express";
import { randomUUID } from "crypto";
import { dbAll, dbRun } from "./db";
import { requireCronSecret } from "./cron-auth";
import { notify } from "./notify";

export const cronRouter = Router();
cronRouter.use(requireCronSecret);

// Replaces the Celery-beat reminder jobs from the original spec with
// Vercel Cron Jobs hitting these three routes on a schedule (see
// vercel.json). Each run is idempotent: `remind()` logs every reminder it
// sends in `reminder_log`, keyed by (reminder_type, entity_id), so running
// the same job again before its cooldown elapses is always a safe no-op --
// a job can simply re-scan the same candidates on every tick.
async function remind(reminderType: string, entityId: string): Promise<boolean> {
  const result = await dbRun(
    "INSERT INTO reminder_log (id, reminder_type, entity_id) VALUES (?, ?, ?) ON CONFLICT (reminder_type, entity_id) DO NOTHING",
    [randomUUID(), reminderType, entityId]
  );
  return result.changes > 0;
}

// ---------------------------------------------------------------------------
// 1. Quote-request reminders -- nudge whoever needs to act when a quote has
//    sat unanswered for 48h: the vendor (for a vendor quote request) or the
//    client (for company proposals/bids still awaiting a decision).
// ---------------------------------------------------------------------------
cronRouter.all("/quote-request-reminders", async (_req, res) => {
  let sent = 0;

  const staleVendorRequests = (await dbAll(
    `SELECT vr.id, vr.requester_user_id, v.name AS vendor_name, v.owner_user_id
     FROM vendor_requests vr
     JOIN vendors v ON v.id = vr.vendor_id
     WHERE vr.status = 'pending' AND vr.created_at < now() - interval '48 hours'`
  )) as any[];
  for (const vr of staleVendorRequests) {
    if (await remind("quote_request_vendor_48h", vr.id)) {
      await notify(
        vr.owner_user_id,
        "quote_request_reminder",
        `A quote request for "${vr.vendor_name}" has been waiting for a response for 2+ days.`,
        { type: "vendor_request", id: vr.id }
      );
      sent++;
    }
  }

  const stalePendingBids = (await dbAll(
    `SELECT b.id, b.request_id, er.client_user_id, er.event_type, er.city
     FROM bids b
     JOIN event_requests er ON er.id = b.request_id
     WHERE b.status = 'pending' AND er.status = 'open' AND b.created_at < now() - interval '48 hours'`
  )) as any[];
  // Group by request so a client with several stale proposals gets one
  // reminder per request, not one per proposal.
  const byRequest = new Map<string, { clientUserId: string; eventType: string; city: string }>();
  for (const b of stalePendingBids) {
    byRequest.set(b.request_id, { clientUserId: b.client_user_id, eventType: b.event_type, city: b.city });
  }
  for (const [requestId, info] of byRequest) {
    if (await remind("quote_request_client_48h", requestId)) {
      await notify(
        info.clientUserId,
        "quote_request_reminder",
        `You have proposals waiting for review on your ${info.eventType} request in ${info.city}.`,
        { type: "event_request", id: requestId }
      );
      sent++;
    }
  }

  res.json({ ok: true, sent });
});

// ---------------------------------------------------------------------------
// 2. Staffing replacement checks -- a role that's short-staffed with its
//    work date coming up in the next 3 days gets flagged to the company
//    that posted it, so they have time to find a replacement before the
//    event, not after.
// ---------------------------------------------------------------------------
cronRouter.all("/staffing-reminders", async (_req, res) => {
  let sent = 0;

  const understaffedRoles = (await dbAll(
    `SELECT r.id, r.title, r.count_needed, r.work_date, e.company_user_id, e.name AS event_name,
       COUNT(h.id) FILTER (WHERE h.status <> 'no_show') AS count_hired
     FROM roles r
     JOIN events e ON e.id = r.event_id
     LEFT JOIN hires h ON h.role_id = r.id
     WHERE r.status = 'open'
       AND r.work_date IS NOT NULL
       AND r.work_date::date BETWEEN now()::date AND (now() + interval '3 days')::date
     GROUP BY r.id, e.company_user_id, e.name
     HAVING COUNT(h.id) FILTER (WHERE h.status <> 'no_show') < r.count_needed`
  )) as any[];

  for (const r of understaffedRoles) {
    if (await remind("staffing_gap_3d", r.id)) {
      const gap = r.count_needed - r.count_hired;
      await notify(
        r.company_user_id,
        "staffing_gap_reminder",
        `"${r.title}" for ${r.event_name} is short ${gap} ${gap === 1 ? "person" : "people"} and starts within 3 days.`,
        { type: "role", id: r.id }
      );
      sent++;
    }
  }

  res.json({ ok: true, sent });
});

// ---------------------------------------------------------------------------
// 3. Event reminders -- a simple heads-up to both sides of an upcoming event
//    48h out, so nothing slips through with no notice at all.
// ---------------------------------------------------------------------------
cronRouter.all("/event-reminders", async (_req, res) => {
  let sent = 0;

  const upcomingEvents = (await dbAll(
    `SELECT id, name, client_user_id, company_user_id
     FROM events
     WHERE status = 'upcoming'
       AND event_date IS NOT NULL
       AND event_date::date BETWEEN now()::date AND (now() + interval '2 days')::date`
  )) as any[];

  for (const e of upcomingEvents) {
    if (await remind("event_reminder_48h", e.id)) {
      await notify(e.company_user_id, "event_reminder", `"${e.name}" is coming up in the next 2 days.`, {
        type: "event",
        id: e.id,
      });
      if (e.client_user_id) {
        await notify(e.client_user_id, "event_reminder", `"${e.name}" is coming up in the next 2 days.`, {
          type: "event",
          id: e.id,
        });
      }
      sent++;
    }
  }

  res.json({ ok: true, sent });
});
