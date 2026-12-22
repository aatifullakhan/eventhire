import { Pool, types, type QueryResultRow } from "pg";

// node-postgres returns BIGINT (OID 20, e.g. every COUNT(*)) as a string by
// default, to avoid silent precision loss above Number.MAX_SAFE_INTEGER.
// This app's counts, sums and pay amounts never approach that range, and the
// route layer (ported from better-sqlite3, which always returned numbers)
// expects plain JS numbers -- so parse BIGINT as a number globally.
types.setTypeParser(20, (val: string) => parseInt(val, 10));

// ---------------------------------------------------------------------------
// Postgres connection. DATABASE_URL is provided by the hosting platform
// (Vercel Postgres / Neon / Supabase all expose one). Falls back to a local
// dev database for `npm run dev` / tests.
// ---------------------------------------------------------------------------
const DATABASE_URL = process.env.DATABASE_URL || "postgresql://postgres:devpass@localhost:5432/eventhire_dev";

export const pool = new Pool({
  connectionString: DATABASE_URL,
  // Vercel Postgres / Neon / Supabase all require TLS; local dev does not.
  ssl: /localhost|127\.0\.0\.1/.test(DATABASE_URL) ? false : { rejectUnauthorized: false },
});

// ---------------------------------------------------------------------------
// Compatibility layer: the whole route layer was written against
// better-sqlite3's synchronous `db.prepare(sql).get/all/run(...args)` API
// using `?` placeholders. Rather than rewrite every call site's SQL dialect,
// these three async helpers accept the exact same `?`-placeholder SQL and
// translate it to Postgres's `$1, $2, ...` form, so each call site only
// needs `db.prepare(sql).get(a, b)` -> `await dbGet(sql, [a, b])` (etc.) —
// a mechanical, low-risk rename rather than a SQL rewrite.
// ---------------------------------------------------------------------------
function toPositional(sql: string): string {
  let out = "";
  let argIndex = 0;
  let inString = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      // SQL-standard escaped quote is '' (two single quotes) -- doesn't toggle state.
      if (inString && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inString = !inString;
      out += ch;
      continue;
    }
    if (ch === "?" && !inString) {
      argIndex++;
      out += `$${argIndex}`;
      continue;
    }
    out += ch;
  }
  return out;
}

export async function dbAll<T extends QueryResultRow = any>(sql: string, params: any[] = []): Promise<T[]> {
  const res = await pool.query<T>(toPositional(sql), params);
  return res.rows;
}

export async function dbGet<T extends QueryResultRow = any>(sql: string, params: any[] = []): Promise<T | undefined> {
  const res = await pool.query<T>(toPositional(sql), params);
  return res.rows[0];
}

export async function dbRun(sql: string, params: any[] = []): Promise<{ changes: number }> {
  const res = await pool.query(toPositional(sql), params);
  return { changes: res.rowCount ?? 0 };
}

// ---------------------------------------------------------------------------
// Schema. Ported 1:1 from the original SQLite schema: TEXT ids (app-generated
// UUIDs) are unchanged, INTEGER 0/1 flags are unchanged (Postgres returns
// them as JS numbers same as better-sqlite3 did), and SQLite's
// `datetime('now')` TEXT timestamps become real `TIMESTAMPTZ DEFAULT now()`
// columns -- the pg driver returns these as JS Date objects, which
// Express's res.json() serializes to proper ISO-8601 strings (a strict
// improvement over the old `datetime('now')` format, and still parses fine
// with `new Date(...)` on the frontend).
// ---------------------------------------------------------------------------
export async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('client','company','volunteer')),
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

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
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS bids (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES event_requests(id) ON DELETE CASCADE,
      company_user_id TEXT NOT NULL REFERENCES users(id),
      message TEXT NOT NULL DEFAULT '',
      quote_amount INTEGER,
      status TEXT NOT NULL CHECK (status IN ('pending','accepted','rejected')) DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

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
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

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
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      volunteer_user_id TEXT NOT NULL REFERENCES users(id),
      message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('pending','accepted','rejected')) DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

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
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      hire_id TEXT NOT NULL REFERENCES hires(id) ON DELETE CASCADE,
      from_user_id TEXT NOT NULL REFERENCES users(id),
      to_user_id TEXT NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      context_type TEXT NOT NULL CHECK (context_type IN ('bid','application')),
      context_id TEXT NOT NULL,
      from_user_id TEXT NOT NULL REFERENCES users(id),
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_messages_context ON messages(context_type, context_id);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      body TEXT NOT NULL,
      link_type TEXT,
      link_id TEXT,
      read_at TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);

    -- ---------- Direct staff hiring (client -> volunteer, no company/event in between) ----------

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
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_direct_offers_volunteer ON direct_offers(volunteer_user_id);
    CREATE INDEX IF NOT EXISTS idx_direct_offers_client ON direct_offers(client_user_id);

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
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_direct_hires_volunteer ON direct_hires(volunteer_user_id);
    CREATE INDEX IF NOT EXISTS idx_direct_hires_client ON direct_hires(client_user_id);

    CREATE TABLE IF NOT EXISTS direct_reviews (
      id TEXT PRIMARY KEY,
      direct_hire_id TEXT NOT NULL REFERENCES direct_hires(id) ON DELETE CASCADE,
      from_user_id TEXT NOT NULL REFERENCES users(id),
      to_user_id TEXT NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- ---------- Vendor marketplace ----------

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
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_vendors_category_city ON vendors(category, city);

    CREATE TABLE IF NOT EXISTS vendor_requests (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      requester_user_id TEXT NOT NULL REFERENCES users(id),
      event_id TEXT REFERENCES events(id),
      message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('pending','quoted','declined','booked')) DEFAULT 'pending',
      quote_amount INTEGER,
      response_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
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
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_milestones_event ON payment_milestones(event_id);

    -- ---------- Agentic platform: event lifecycle, approvals, agent activity ----------

    CREATE TABLE IF NOT EXISTS event_workflow_state (
      event_request_id TEXT PRIMARY KEY REFERENCES event_requests(id) ON DELETE CASCADE,
      state TEXT NOT NULL CHECK (state IN (
        'INQUIRY','REQUIREMENTS_GATHERING','PLANNING','QUOTE_REQUESTS',
        'PROPOSAL_COMPARISON','CLIENT_APPROVAL','BOOKING','STAFFING',
        'EVENT_PREPARATION','EVENT_EXECUTION','COMPLETION','FEEDBACK_AND_REPORT','CANCELLED'
      )) DEFAULT 'INQUIRY',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS event_workflow_history (
      id TEXT PRIMARY KEY,
      event_request_id TEXT NOT NULL REFERENCES event_requests(id) ON DELETE CASCADE,
      from_state TEXT,
      to_state TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      actor TEXT NOT NULL DEFAULT 'system',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_workflow_history_request ON event_workflow_history(event_request_id);

    CREATE TABLE IF NOT EXISTS approval_requests (
      id TEXT PRIMARY KEY,
      event_request_id TEXT REFERENCES event_requests(id) ON DELETE CASCADE,
      requested_by_agent TEXT NOT NULL,
      action_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      financial_impact INTEGER,
      payload TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')) DEFAULT 'pending',
      decided_by_user_id TEXT REFERENCES users(id),
      decided_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_approvals_event ON approval_requests(event_request_id);
    CREATE INDEX IF NOT EXISTS idx_approvals_status ON approval_requests(status);

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      event_request_id TEXT REFERENCES event_requests(id) ON DELETE CASCADE,
      agent_name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('queued','running','awaiting_approval','completed','cancelled','failed')) DEFAULT 'queued',
      input TEXT NOT NULL DEFAULT '{}',
      output TEXT,
      error TEXT,
      started_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_agent_runs_event ON agent_runs(event_request_id);

    CREATE TABLE IF NOT EXISTS agent_tasks (
      id TEXT PRIMARY KEY,
      agent_run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      tool_name TEXT NOT NULL,
      input TEXT NOT NULL DEFAULT '{}',
      output TEXT,
      status TEXT NOT NULL CHECK (status IN ('running','completed','failed')) DEFAULT 'running',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_agent_tasks_run ON agent_tasks(agent_run_id);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_type TEXT NOT NULL CHECK (actor_type IN ('user','agent','system')),
      actor_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      detail TEXT NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);

    -- ---------- Scheduled jobs: dedupe log for reminders a cron job has already sent ----------
    -- A cron job runs repeatedly (every few hours); without this, the same
    -- "quote still pending" or "event in 2 days" reminder would be re-sent
    -- on every run. (reminder_type, entity_id) is unique, so a job can
    -- attempt the same reminder on every tick and rely on ON CONFLICT DO
    -- NOTHING to make each one a no-op after the first.
    CREATE TABLE IF NOT EXISTS reminder_log (
      id TEXT PRIMARY KEY,
      reminder_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (reminder_type, entity_id)
    );
  `);

  // Columns added after the initial release.
  const extraColumns: Array<[string, string, string]> = [
    ["volunteers", "id_doc_type", "TEXT"],
    ["volunteers", "id_doc_number", "TEXT"],
    ["volunteers", "id_doc_photo", "TEXT"],
    ["volunteers", "id_verification_status", "TEXT NOT NULL DEFAULT 'none'"],
    ["companies", "verification_doc", "TEXT"],
    ["companies", "verification_note", "TEXT"],
    ["companies", "verification_status", "TEXT NOT NULL DEFAULT 'none'"],
    ["hires", "no_show_reason", "TEXT"],
    ["hires", "dispute_reason", "TEXT"],
    ["hires", "dispute_raised_by", "TEXT"],
    ["hires", "dispute_raised_at", "TEXT"],
    ["hires", "dispute_resolved_at", "TEXT"],
    ["volunteers", "languages", "TEXT NOT NULL DEFAULT ''"],
    ["volunteers", "certifications", "TEXT NOT NULL DEFAULT ''"],
    // Links an approval_requests row back to the LangGraph run (thread id)
    // it paused, so a human decision can resume (or cancel) the right run
    // in the Python agent service. Nullable: not every approval request
    // will originate from an agent run forever, and existing rows (there
    // are none pre-Phase-3, but future non-agent approval flows might add
    // some) shouldn't require one.
    ["approval_requests", "agent_run_id", "TEXT"],
    // Google "sub" (the stable per-account id Google issues), set the
    // first time a user signs in with Google -- see routes-auth.ts'
    // POST /auth/google. Nullable: most existing accounts have none.
    ["users", "google_id", "TEXT"],
  ];
  for (const [table, column, def] of extraColumns) {
    await pool.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${def}`);
  }
  // A unique index (not a UNIQUE column constraint) so this is easy to
  // re-run: multiple NULLs are fine either way, but `IF NOT EXISTS` only
  // works on the index form.
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL`);
  // A Google-only account never has a usable password -- signup still
  // generates a random, never-revealed hash/salt pair for it (see
  // POST /auth/google) rather than relaxing this to NULL, so every other
  // query that already assumes these columns are non-null (there's only
  // the one, in POST /auth/login) keeps working unchanged.

  // CREATE TABLE IF NOT EXISTS above only sets this CHECK constraint on a
  // brand-new database -- a table created before `awaiting_approval` and
  // `cancelled` were added still has the old, narrower constraint, so
  // widen it explicitly for an already-existing table too.
  await pool.query(`ALTER TABLE agent_runs DROP CONSTRAINT IF EXISTS agent_runs_status_check`);
  await pool.query(
    `ALTER TABLE agent_runs ADD CONSTRAINT agent_runs_status_check
     CHECK (status IN ('queued','running','awaiting_approval','completed','cancelled','failed'))`
  );

  await enableRowLevelSecurity();
}

// ---------------------------------------------------------------------------
// Row Level Security.
//
// This app's own connection (this pool, using DATABASE_URL) is expected to
// authenticate as Supabase's `postgres` superuser or `service_role` --
// both of which have BYPASSRLS and are completely unaffected by any of
// this. Every authorization decision the app makes (who can see whose
// email/phone, who can decide whose approval, etc.) is already enforced
// in the route layer (see viewerCanSeeContact in routes.ts) and stays
// exactly as it is.
//
// What this protects against is a *different* door into the same
// database: Supabase auto-exposes every table in the `public` schema
// through its own PostgREST REST API (and GraphQL), reachable with just
// the project's `anon` key -- a key that's meant to be public/embeddable
// and is not a secret. A table with RLS disabled is, by Postgres/
// PostgREST's own default, fully readable (often writable) through that
// API by anyone holding that key, completely bypassing every check this
// app's Express routes make. This app has no Supabase Auth session and
// no per-row ownership column scheme built around `auth.uid()`, so there
// is no meaningful "authenticated user can see their own row" policy to
// write here -- the right default is simply: nothing is reachable via
// that API at all. Enabling RLS with zero policies does exactly that
// (default-deny for every role except one with BYPASSRLS), with no
// effect on this app's own queries.
//
// Idempotent and cheap to re-run: ENABLE ROW LEVEL SECURITY on a table
// that already has it enabled is a harmless no-op, so this runs on every
// cold start the same way the rest of `migrate()` does.
async function enableRowLevelSecurity() {
  const tables = [
    "users",
    "sessions",
    "companies",
    "volunteers",
    "event_requests",
    "bids",
    "events",
    "roles",
    "applications",
    "hires",
    "reviews",
    "messages",
    "notifications",
    "direct_offers",
    "direct_hires",
    "direct_reviews",
    "vendors",
    "vendor_requests",
    "payment_milestones",
    "event_workflow_state",
    "event_workflow_history",
    "approval_requests",
    "agent_runs",
    "agent_tasks",
    "audit_logs",
    "reminder_log",
  ];
  for (const table of tables) {
    await pool.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
  }
}
