import Database from "better-sqlite3";
import path from "path";

const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, "..", "eventhire.db");

export const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function addColumnIfMissing(table: string, columnDef: string) {
  const columnName = columnDef.trim().split(/\s+/)[0];
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`);
  }
}

export function migrate() {
  db.exec(`
    -- One row per account, whatever role it plays.
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('client','company','volunteer')),
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Company profile, one per company-role user.
    CREATE TABLE IF NOT EXISTS companies (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      company_name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      services TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      verified INTEGER NOT NULL DEFAULT 0,
      rating_sum INTEGER NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0
    );

    -- Volunteer profile, one per volunteer-role user.
    CREATE TABLE IF NOT EXISTS volunteers (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      bio TEXT NOT NULL DEFAULT '',
      skills TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      id_verified INTEGER NOT NULL DEFAULT 0,
      profile_photo TEXT,
      rating_sum INTEGER NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0
    );

    -- A client's "I need to organise an event" post -- open to every company to bid on.
    CREATE TABLE IF NOT EXISTS event_requests (
      id TEXT PRIMARY KEY,
      client_user_id TEXT NOT NULL REFERENCES users(id),
      event_type TEXT NOT NULL,
      city TEXT NOT NULL,
      preferred_date TEXT,
      guest_count INTEGER,
      budget_range TEXT,
      details TEXT,
      status TEXT NOT NULL CHECK (status IN ('open','awarded','closed')) DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- A company's proposal on a request.
    CREATE TABLE IF NOT EXISTS bids (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES event_requests(id) ON DELETE CASCADE,
      company_user_id TEXT NOT NULL REFERENCES users(id),
      message TEXT NOT NULL DEFAULT '',
      quote_amount INTEGER,
      status TEXT NOT NULL CHECK (status IN ('pending','accepted','rejected')) DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- A real, scheduled event a company is running -- created once a bid is accepted
    -- (or directly by a company with no client request at all).
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      request_id TEXT REFERENCES event_requests(id),
      company_user_id TEXT NOT NULL REFERENCES users(id),
      client_user_id TEXT REFERENCES users(id),
      name TEXT NOT NULL,
      event_type TEXT NOT NULL,
      city TEXT NOT NULL,
      event_date TEXT,
      status TEXT NOT NULL CHECK (status IN ('upcoming','completed')) DEFAULT 'upcoming',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- A volunteer/staff role a company needs filled for one of its events.
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      count_needed INTEGER NOT NULL DEFAULT 1,
      pay_amount INTEGER,
      pay_unit TEXT NOT NULL CHECK (pay_unit IN ('per_event','per_day','per_hour')) DEFAULT 'per_event',
      work_date TEXT,
      status TEXT NOT NULL CHECK (status IN ('open','closed')) DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- A volunteer applying to a role.
    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      volunteer_user_id TEXT NOT NULL REFERENCES users(id),
      message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('pending','accepted','rejected')) DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Created the moment a company accepts an application -- this is the volunteer's
    -- actual job for that event, and the row that their verified work history is built from.
    CREATE TABLE IF NOT EXISTS hires (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      application_id TEXT NOT NULL REFERENCES applications(id),
      volunteer_user_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK (status IN ('hired','checked_in','completed','no_show')) DEFAULT 'hired',
      checkin_photo TEXT,
      checkin_at TEXT,
      completed_at TEXT,
      no_show_reason TEXT,
      dispute_reason TEXT,
      dispute_raised_by TEXT,
      dispute_raised_at TEXT,
      dispute_resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- A rating either side leaves after a hire completes -- what makes the
    -- platform trustworthy: every completed job gets a public, verifiable review.
    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      hire_id TEXT NOT NULL REFERENCES hires(id) ON DELETE CASCADE,
      from_user_id TEXT NOT NULL REFERENCES users(id),
      to_user_id TEXT NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- A message in a thread attached to a bid or an application -- lets a client
    -- talk to a bidding company, or a company talk to an applicant, before/after a decision.
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      context_type TEXT NOT NULL CHECK (context_type IN ('bid','application')),
      context_id TEXT NOT NULL,
      from_user_id TEXT NOT NULL REFERENCES users(id),
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_messages_context ON messages(context_type, context_id);

    -- An in-app notification for a user -- new bid, application accepted, checked in, etc.
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      body TEXT NOT NULL,
      link_type TEXT,
      link_id TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);

    -- ---------- Direct staff hiring (client -> volunteer, no company/event in between) ----------

    -- A client's offer directly to one named volunteer, for a one-off job.
    CREATE TABLE IF NOT EXISTS direct_offers (
      id TEXT PRIMARY KEY,
      client_user_id TEXT NOT NULL REFERENCES users(id),
      volunteer_user_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      event_name TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      work_date TEXT,
      pay_amount INTEGER,
      pay_unit TEXT NOT NULL CHECK (pay_unit IN ('per_event','per_day','per_hour')) DEFAULT 'per_event',
      status TEXT NOT NULL CHECK (status IN ('pending','accepted','declined')) DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_direct_offers_volunteer ON direct_offers(volunteer_user_id);
    CREATE INDEX IF NOT EXISTS idx_direct_offers_client ON direct_offers(client_user_id);

    -- Created once a volunteer accepts a direct offer -- mirrors the shape of `hires`
    -- but with no company/role/event behind it, since this job is client-to-volunteer direct.
    CREATE TABLE IF NOT EXISTS direct_hires (
      id TEXT PRIMARY KEY,
      offer_id TEXT NOT NULL REFERENCES direct_offers(id) ON DELETE CASCADE,
      client_user_id TEXT NOT NULL REFERENCES users(id),
      volunteer_user_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      event_name TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      work_date TEXT,
      pay_amount INTEGER,
      pay_unit TEXT NOT NULL CHECK (pay_unit IN ('per_event','per_day','per_hour')) DEFAULT 'per_event',
      status TEXT NOT NULL CHECK (status IN ('hired','checked_in','completed','no_show')) DEFAULT 'hired',
      checkin_photo TEXT,
      checkin_at TEXT,
      completed_at TEXT,
      no_show_reason TEXT,
      dispute_reason TEXT,
      dispute_raised_by TEXT,
      dispute_raised_at TEXT,
      dispute_resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_direct_hires_volunteer ON direct_hires(volunteer_user_id);
    CREATE INDEX IF NOT EXISTS idx_direct_hires_client ON direct_hires(client_user_id);

    -- A rating either side leaves after a direct hire completes.
    CREATE TABLE IF NOT EXISTS direct_reviews (
      id TEXT PRIMARY KEY,
      direct_hire_id TEXT NOT NULL REFERENCES direct_hires(id) ON DELETE CASCADE,
      from_user_id TEXT NOT NULL REFERENCES users(id),
      to_user_id TEXT NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- ---------- Vendor marketplace (venue, catering, decoration, photography, sound, equipment) ----------

    CREATE TABLE IF NOT EXISTS vendors (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      category TEXT NOT NULL CHECK (category IN ('venue','catering','decoration','photography','sound','equipment')),
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      price_range TEXT NOT NULL DEFAULT '',
      contact_phone TEXT,
      rating_sum INTEGER NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_vendors_category_city ON vendors(category, city);

    -- A client or company asking one vendor for a quote, optionally tied to an event.
    CREATE TABLE IF NOT EXISTS vendor_requests (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      requester_user_id TEXT NOT NULL REFERENCES users(id),
      event_id TEXT REFERENCES events(id),
      message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('pending','quoted','declined','booked')) DEFAULT 'pending',
      quote_amount INTEGER,
      response_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_vendor_requests_vendor ON vendor_requests(vendor_id);
    CREATE INDEX IF NOT EXISTS idx_vendor_requests_requester ON vendor_requests(requester_user_id);

    -- ---------- Milestone payments (status tracking only -- see note in routes) ----------

    CREATE TABLE IF NOT EXISTS payment_milestones (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      created_by_user_id TEXT NOT NULL REFERENCES users(id),
      label TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending','held','released')) DEFAULT 'pending',
      due_date TEXT,
      released_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_milestones_event ON payment_milestones(event_id);
  `);

  // Columns added after the initial release -- applied defensively so a warm
  // serverless instance that already created these tables on an older schema
  // still picks them up without a full drop/reseed.
  addColumnIfMissing("volunteers", "id_doc_type TEXT");
  addColumnIfMissing("volunteers", "id_doc_number TEXT");
  addColumnIfMissing("volunteers", "id_doc_photo TEXT");
  addColumnIfMissing("volunteers", "id_verification_status TEXT NOT NULL DEFAULT 'none'");
  addColumnIfMissing("companies", "verification_doc TEXT");
  addColumnIfMissing("companies", "verification_note TEXT");
  addColumnIfMissing("companies", "verification_status TEXT NOT NULL DEFAULT 'none'");
  addColumnIfMissing("hires", "no_show_reason TEXT");
  addColumnIfMissing("hires", "dispute_reason TEXT");
  addColumnIfMissing("hires", "dispute_raised_by TEXT");
  addColumnIfMissing("hires", "dispute_raised_at TEXT");
  addColumnIfMissing("hires", "dispute_resolved_at TEXT");
  addColumnIfMissing("volunteers", "languages TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing("volunteers", "certifications TEXT NOT NULL DEFAULT ''");
}
