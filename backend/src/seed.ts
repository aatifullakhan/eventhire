import { randomUUID } from "crypto";
import { dbRun, migrate, pool } from "./db";
import { hashPassword } from "./auth";

// A tiny 1x1 px placeholder "selfie" so demo check-ins have something to show.
const PLACEHOLDER_PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

export async function seed() {
  await migrate();

  await pool.query(`
    DELETE FROM reviews;
    DELETE FROM hires;
    DELETE FROM applications;
    DELETE FROM roles;
    DELETE FROM events;
    DELETE FROM bids;
    DELETE FROM event_requests;
    DELETE FROM volunteers;
    DELETE FROM companies;
    DELETE FROM sessions;
    DELETE FROM users;
  `);

  const DEMO_PASSWORD = "demo1234";

  async function makeUser(role: "client" | "company" | "volunteer", name: string, email: string, phone: string) {
    const id = randomUUID();
    const { hash, salt } = hashPassword(DEMO_PASSWORD);
    await dbRun(
      "INSERT INTO users (id, role, name, email, phone, password_hash, password_salt) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [id, role, name, email, phone, hash, salt]
    );
    return id;
  }

  // ---- Clients ----
  const client1 = await makeUser("client", "Ritika Shah", "ritika@example.com", "+919845011234");
  const client2 = await makeUser("client", "CellStrat HR", "hr@cellstrat.example.com", "+918022334455");

  // ---- Companies ----
  const company1 = await makeUser("company", "Aatif", "aatifullakhan2210@mail.com", "+919000011111");
  await dbRun(
    "INSERT INTO companies (user_id, company_name, bio, services, city, verified, rating_sum, rating_count) VALUES (?, ?, ?, ?, ?, 1, 9, 2)",
    [
      company1,
      "AANova Events",
      "Full-service event management for weddings, corporate offsites and college fests.",
      "Weddings,Corporate offsites,College fests",
      "Bengaluru",
    ]
  );

  const company2 = await makeUser("company", "Meera Pillai", "meera@glamoccasions.example.com", "+919000022222");
  await dbRun(
    "INSERT INTO companies (user_id, company_name, bio, services, city, verified, rating_sum, rating_count) VALUES (?, ?, ?, ?, ?, 1, 4, 1)",
    [company2, "Glam Occasions", "Boutique wedding and social event planners.", "Weddings,Birthdays", "Bengaluru"]
  );

  const company3 = await makeUser("company", "Arjun Mehta", "arjun@stagecraftevents.example.com", "+919000033333");
  await dbRun(
    "INSERT INTO companies (user_id, company_name, bio, services, city, verified, rating_sum, rating_count) VALUES (?, ?, ?, ?, ?, 0, 0, 0)",
    [company3, "StageCraft Events", "Corporate conferences and product launches.", "Corporate offsites,Conferences", "Goa"]
  );

  // ---- Volunteers ----
  async function makeVolunteer(name: string, email: string, phone: string, bio: string, skills: string, city: string) {
    const id = await makeUser("volunteer", name, email, phone);
    await dbRun("INSERT INTO volunteers (user_id, bio, skills, city, id_verified) VALUES (?, ?, ?, ?, 1)", [
      id,
      bio,
      skills,
      city,
    ]);
    return id;
  }

  const vol1 = await makeVolunteer(
    "Sneha Kulkarni",
    "sneha.k@example.com",
    "+919663044120",
    "Final-year student, has worked registration desks for 3 college fests.",
    "Registration,Crowd management,Hindi,English",
    "Bengaluru"
  );
  const vol2 = await makeVolunteer(
    "Mohit Shetty",
    "mohit.s@example.com",
    "+919663044121",
    "Experienced event volunteer, comfortable with AV equipment.",
    "AV support,Stage management,Kannada,English",
    "Bengaluru"
  );
  const vol3 = await makeVolunteer(
    "Divya Nair",
    "divya.n@example.com",
    "+919663044122",
    "Hospitality student, loves guest-facing roles.",
    "Guest relations,Hospitality,Malayalam,English",
    "Bengaluru"
  );
  const vol4 = await makeVolunteer(
    "Kiran Hegde",
    "kiran.h@example.com",
    "+919663044123",
    "Part-time photographer looking for event gigs.",
    "Photography,Social media,English",
    "Goa"
  );
  const vol5 = await makeVolunteer(
    "Anjali Rao",
    "anjali.r@example.com",
    "+919663044124",
    "First-time applicant, enthusiastic and available weekends.",
    "Registration,Ushering",
    "Bengaluru"
  );

  // ---- A closed loop: client1 -> request -> company1 wins bid -> event -> role -> vol1 hired, checked in, completed, reviewed both ways ----
  const reqId = randomUUID();
  await dbRun(
    `INSERT INTO event_requests (id, client_user_id, event_type, city, preferred_date, guest_count, budget_range, details, status)
     VALUES (?, ?, 'Wedding', 'Bengaluru', '2027-02-14', 220, '₹12L - ₹18L', 'Wedding across 3 functions, need full planning + day-of staffing.', 'awarded')`,
    [reqId, client1]
  );

  const bidWinId = randomUUID();
  await dbRun(
    "INSERT INTO bids (id, request_id, company_user_id, message, quote_amount, status) VALUES (?, ?, ?, ?, ?, 'accepted')",
    [bidWinId, reqId, company1, "We'd love to run this -- full planning, décor and on-ground staffing included.", 1500000]
  );

  const bidLoseId = randomUUID();
  await dbRun(
    "INSERT INTO bids (id, request_id, company_user_id, message, quote_amount, status) VALUES (?, ?, ?, ?, ?, 'rejected')",
    [bidLoseId, reqId, company2, "We can do decor + coordination for this budget.", 1700000]
  );

  const event1 = randomUUID();
  await dbRun(
    `INSERT INTO events (id, request_id, company_user_id, client_user_id, name, event_type, city, event_date, status)
     VALUES (?, ?, ?, ?, 'Ritika & Arjun — Wedding', 'Wedding', 'Bengaluru', '2027-02-14', 'upcoming')`,
    [event1, reqId, company1, client1]
  );

  // A second, already-completed event for company1, used to show a finished work history.
  const event0 = randomUUID();
  await dbRun(
    `INSERT INTO events (id, company_user_id, client_user_id, name, event_type, city, event_date, status)
     VALUES (?, ?, ?, 'Atria Techfest Dry Run', 'College', 'Bengaluru', '2026-11-20', 'completed')`,
    [event0, company1, client2]
  );

  const roleCompleted = randomUUID();
  await dbRun(
    `INSERT INTO roles (id, event_id, title, description, count_needed, pay_amount, pay_unit, work_date, status)
     VALUES (?, ?, 'Registration desk volunteer', 'Check in guests, hand out badges.', 2, 1500, 'per_day', '2026-11-20', 'closed')`,
    [roleCompleted, event0]
  );

  const appCompletedId = randomUUID();
  await dbRun(
    "INSERT INTO applications (id, role_id, volunteer_user_id, message, status) VALUES (?, ?, ?, ?, 'accepted')",
    [appCompletedId, roleCompleted, vol1, "I've done registration desks before, happy to help!"]
  );

  const hireCompletedId = randomUUID();
  await dbRun(
    `INSERT INTO hires (id, role_id, application_id, volunteer_user_id, status, checkin_photo, checkin_at, completed_at)
     VALUES (?, ?, ?, ?, 'completed', ?, now() - interval '32 days', now() - interval '32 days' + interval '6 hours')`,
    [hireCompletedId, roleCompleted, appCompletedId, vol1, PLACEHOLDER_PHOTO]
  );

  await dbRun(
    "INSERT INTO reviews (id, hire_id, from_user_id, to_user_id, rating, comment) VALUES (?, ?, ?, ?, 5, 'Punctual, friendly, handled the registration queue really well.')",
    [randomUUID(), hireCompletedId, company1, vol1]
  );
  await dbRun(
    "INSERT INTO reviews (id, hire_id, from_user_id, to_user_id, rating, comment) VALUES (?, ?, ?, ?, 5, 'Well organised, paid on time, clear instructions.')",
    [randomUUID(), hireCompletedId, vol1, company1]
  );

  // ---- Open roles on the upcoming wedding (event1), with a mix of states ----
  const roleUsher = randomUUID();
  await dbRun(
    `INSERT INTO roles (id, event_id, title, description, count_needed, pay_amount, pay_unit, work_date, status)
     VALUES (?, ?, 'Guest ushers', 'Guide guests to seating across 3 functions.', 4, 2000, 'per_day', '2027-02-14', 'open')`,
    [roleUsher, event1]
  );

  const roleAV = randomUUID();
  await dbRun(
    `INSERT INTO roles (id, event_id, title, description, count_needed, pay_amount, pay_unit, work_date, status)
     VALUES (?, ?, 'AV support', 'Run mic handoffs and playlist during the reception.', 1, 3000, 'per_day', '2027-02-14', 'open')`,
    [roleAV, event1]
  );

  // vol2 already hired (not yet checked in) for AV support
  const appHiredId = randomUUID();
  await dbRun(
    "INSERT INTO applications (id, role_id, volunteer_user_id, message, status) VALUES (?, ?, ?, ?, 'accepted')",
    [appHiredId, roleAV, vol2, "I've run AV for 10+ weddings, can bring my own mixer."]
  );
  await dbRun("UPDATE roles SET status = 'closed' WHERE id = ?", [roleAV]);
  await dbRun(
    "INSERT INTO hires (id, role_id, application_id, volunteer_user_id, status) VALUES (?, ?, ?, ?, 'hired')",
    [randomUUID(), roleAV, appHiredId, vol2]
  );

  // vol3 and vol5 have pending applications on the usher role, vol4 withdrew interest (rejected)
  const appPending1 = randomUUID();
  await dbRun(
    "INSERT INTO applications (id, role_id, volunteer_user_id, message, status) VALUES (?, ?, ?, ?, 'pending')",
    [appPending1, roleUsher, vol3, "Available for all 3 days, have ushered at 2 weddings before."]
  );
  const appPending2 = randomUUID();
  await dbRun(
    "INSERT INTO applications (id, role_id, volunteer_user_id, message, status) VALUES (?, ?, ?, ?, 'pending')",
    [appPending2, roleUsher, vol5, "First event, but very reliable and a quick learner."]
  );
  await dbRun(
    "INSERT INTO applications (id, role_id, volunteer_user_id, message, status) VALUES (?, ?, ?, ?, 'rejected')",
    [randomUUID(), roleUsher, vol4, "Can only do day 1."]
  );

  // ---- A second, still-open client request for company2/company3 to bid on ----
  const reqOpenId = randomUUID();
  await dbRun(
    `INSERT INTO event_requests (id, client_user_id, event_type, city, preferred_date, guest_count, budget_range, details, status)
     VALUES (?, ?, 'Corporate', 'Goa', '2027-01-10', 150, '₹20L - ₹25L', 'Need a 3-day company offsite planned end to end.', 'open')`,
    [reqOpenId, client2]
  );
  await dbRun(
    "INSERT INTO bids (id, request_id, company_user_id, message, quote_amount, status) VALUES (?, ?, ?, ?, ?, 'pending')",
    [randomUUID(), reqOpenId, company3, "We specialise in corporate offsites in Goa, can share a full proposal.", 2200000]
  );

  // An open gig from company3, independent of any client request, so volunteers have more than one option.
  const eventIndependent = randomUUID();
  await dbRun(
    `INSERT INTO events (id, company_user_id, name, event_type, city, event_date, status)
     VALUES (?, ?, 'Product Launch — Lumio', 'Corporate', 'Goa', '2027-01-25', 'upcoming')`,
    [eventIndependent, company3]
  );
  await dbRun(
    `INSERT INTO roles (id, event_id, title, description, count_needed, pay_amount, pay_unit, work_date, status)
     VALUES (?, ?, 'Event photographer', 'Cover the launch keynote and after-party.', 1, 8000, 'per_event', '2027-01-25', 'open')`,
    [randomUUID(), eventIndependent]
  );

  console.log("Seed complete.");
  console.log("Demo login (all roles, password: demo1234):");
  console.log("  client:    ritika@example.com");
  console.log("  company:   aatifullakhan2210@mail.com (AANova Events)");
  console.log("  volunteer: sneha.k@example.com");
}

if (require.main === module) {
  seed().then(() => process.exit(0)).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
