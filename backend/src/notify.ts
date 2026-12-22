import { randomUUID } from "crypto";
import { dbRun } from "./db";

export type NotificationType =
  | "bid_received"
  | "bid_accepted"
  | "application_received"
  | "application_accepted"
  | "application_rejected"
  | "checked_in"
  | "hire_completed"
  | "no_show"
  | "dispute_raised"
  | "new_message"
  | "id_verified"
  | "id_rejected"
  | "company_verified"
  | "company_rejected"
  | "direct_offer_received"
  | "direct_offer_accepted"
  | "direct_offer_declined"
  | "direct_hire_checked_in"
  | "direct_hire_completed"
  | "direct_hire_no_show"
  | "direct_dispute_raised"
  | "vendor_request_received"
  | "vendor_request_responded"
  | "milestone_released"
  | "replacement_suggested"
  | "approval_requested"
  | "quote_request_reminder"
  | "staffing_gap_reminder"
  | "event_reminder";

/** Writes one in-app notification for a user. Never throws -- a failed
 * notification should never break the action that triggered it. */
export async function notify(
  userId: string,
  type: NotificationType,
  body: string,
  link?: { type: string; id: string }
): Promise<void> {
  try {
    await dbRun(
      "INSERT INTO notifications (id, user_id, type, body, link_type, link_id) VALUES (?, ?, ?, ?, ?, ?)",
      [randomUUID(), userId, type, body, link?.type ?? null, link?.id ?? null]
    );
  } catch {
    // best-effort only
  }
}

export function serializeNotification(n: any) {
  return {
    id: n.id,
    type: n.type,
    body: n.body,
    linkType: n.link_type,
    linkId: n.link_id,
    read: !!n.read_at,
    createdAt: n.created_at,
  };
}
