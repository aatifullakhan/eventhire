import { randomUUID } from "crypto";
import { db, migrate } from "./db";
import { hashPassword } from "./auth";

// A tiny 1x1 px placeholder "selfie" so demo check-ins have something to show.
const PLACEHOLDER_PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

export function seed() {
  migrate();

  db.exec(`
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

  function makeUser(role: "client" | "company" | "volunteer", name: string, email: string, phone: string) {
    const id = randomUUID();
    const { hash, salt } = hashPassword(DEMO_PASSWORD);
    db.prepare(
      "INSERT INTO users (id, role, name, email, phone, password_hash, password_salt) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(id, role, name, email, phone, hash, salt);
    return id;
  }

  // ---- Clients ----
  const client1 = makeUser("client", "Ritika Shah", "ritika@example.com", "+919845011234");
  const client2 = makeUser("client", "CellStrat HR", "hr@cellstrat.example.com", "+918022334455");

  // ---- Companies ----
  const company1 = makeUser("company", "Aatif", "aatifullakhan2210@mail.com", "+919000011111");
  db.prepare(
    "INSERT INTO companies (user_id, company_name, bio, services, city, verified, rating_sum, rating_count) VALUES (?, ?, ?, ?, ?, 1, 9, 2)"
  ).run(
    company1,
    "AANova Events",
    "Full-service event management for weddings, corporate offsites and college fests.",
    "Weddings,Corporate offsites,College fests",
    "Bengaluru"
  );

  const company2 = makeUser("company", "Meera Pillai", "meera@glamoccasions.example.com", "+919000022222");
  db.prepare(
    "INSERT INTO companies (user_id, company_name, bio, services, city, verified, rating_sum, rating_count) VALUES (?, ?, ?, ?, ?, 1, 4, 1)"
  ).run(company2, "Glam Occasions", "Boutique wedding and social event planners.", "Weddings,Birthdays", "Bengaluru");

  const company3 = makeUser("company", "Arjun Mehta", "arjun@stagecraftevents.example.com", "+919000033333");
  db.prepare(
    "INSERT INTO companies (user_id, company_name, bio, services, city, verified, rating_sum, rating_count) VALUES (?, ?, ?, ?, ?, 0, 0, 0)"
  ).run(company3, "StageCraft Events", "Corporate conferences and product launches.", "Corporate offsites,Conferences", "Goa");

  // ---- Volunteers ----
  function makeVolunteer(name: string, email: string, phone: string, bio: string, skills: string, city: string) {
    const id = makeUser("volunteer", name, email, phone);
    db.prepare("INSERT INTO volunteers (user_id, bio, skills, city, id_verified) VALUES (?, ?, ?, ?, 1)").run(
      id,
      bio,
      skills,
      city
    );
    return id;
  }

  const vol1 = makeVolunteer(
    "Sneha Kulkarni",
    "sneha.k@example.com",
    "+919663044120",
    "Final-year student, has worked registration desks for 3 college fests.",
    "Registration,Crowd management,Hindi,English",
    "Bengaluru"
  );
  const vol2 = makeVolunteer(
    "Mohit Shetty",
    "mohit.s@example.com",
    "+919663044121",
    "Experienced event volunteer, comfortable with AV equipment.",
    "AV support,Stage management,Kannada,English",
    "Bengaluru"
  );
  const vol3 = makeVolunteer(
    "Divya Nair",
    "divya.n@example.com",
    "+919663044122",
    "Hospitality student, loves guest-facing roles.",
    "Guest relations,Hospitality,Malayalam,English",
    "Bengaluru"
  );
  const vol4 = makeVolunteer(
    "Kiran Hegde",
    "kiran.h@example.com",
    "+919663044123",
    "Part-time photographer looking for event gigs.",
    "Photography,Social media,English",
    "Goa"
  );
  const vol5 = makeVolunteer(
    "Anjali Rao",
    "anjali.r@example.com",
    "+919663044124",
    "First-time applicant, enthusiastic and available weekends.",
    "Registration,Ushering",
    "Bengaluru"
  );

  // ---- A closed loop: client1 -> request -> company1 wins bid -> event -> role -> vol1 hired, checked in, completed, reviewed both ways ----
  const reqId = randomUUID();
  db.prepare(
    `INSERT INTO event_requests (id, client_user_id, event_type, city, preferred_date, guest_count, budget_range, details, status)
     VALUES (?, ?, 'Wedding', 'Bengaluru', '2027-02-14', 220, '₹12L - ₹18L', 'Wedding across 3 functions, need full planning + day-of staffing.', 'awarded')`
  ).run(reqId, client1);

  const bidWinId = randomUUID();
  db.prepare(
    "INSERT INTO bids (id, request_id, company_user_id, message, quote_amount, status) VALUES (?, ?, ?, ?, ?, 'accepted')"
  ).run(bidWinId, reqId, company1, "We'd love to run this -- full planning, décor and on-ground staffing included.", 1500000);

  const bidLoseId = randomUUID();
  db.prepare(
    "INSERT INTO bids (id, request_id, company_user_id, message, quote_amount, status) VALUES (?, ?, ?, ?, ?, 'rejected')"
  ).run(bidLoseId, reqId, company2, "We can do decor + coordination for this budget.", 1700000);

  const event1 = randomUUID();
  db.prepare(
    `INSERT INTO events (id, request_id, company_user_id, client_user_id, name, event_type, city, event_date, status)
     VALUES (?, ?, ?, ?, 'Ritika & Arjun — Wedding', 'Wedding', 'Bengaluru', '2027-02-14', 'upcoming')`
  ).run(event1, reqId, company1, client1);

  // A second, already-completed event for company1, used to show a finished work history.
  const event0 = randomUUID();
  db.prepare(
    `INSERT INTO events (id, company_user_id, client_user_id, name, event_type, city, event_date, status)
     VALUES (?, ?, ?, 'Atria Techfest Dry Run', 'College', 'Bengaluru', '2026-11-20', 'completed')`
  ).run(event0, company1, client2);

  const roleCompleted = randomUUID();
  db.prepare(
    `INSERT INTO roles (id, event_id, title, description, count_needed, pay_amount, pay_unit, work_date, status)
     VALUES (?, ?, 'Registration desk volunteer', 'Check in guests, hand out badges.', 2, 1500, 'per_day', '2026-11-20', 'closed')`
  ).run(roleCompleted, event0);

  const appCompletedId = randomUUID();
  db.prepare(
    "INSERT INTO applications (id, role_id, volunteer_user_id, message, status) VALUES (?, ?, ?, ?, 'accepted')"
  ).run(appCompletedId, roleCompleted, vol1, "I've done registration desks before, happy to help!");

  const hireCompletedId = randomUUID();
  db.prepare(
    `INSERT INTO hires (id, role_id, application_id, volunteer_user_id, status, checkin_photo, checkin_at, completed_at)
     VALUES (?, ?, ?, ?, 'completed', ?, datetime('now','-32 days'), datetime('now','-32 days','+6 hours'))`
  ).run(hireCompletedId, roleCompleted, appCompletedId, vol1, PLACEHOLDER_PHOTO);

  db.prepare(
    "INSERT INTO reviews (id, hire_id, from_user_id, to_user_id, rating, comment) VALUES (?, ?, ?, ?, 5, 'Punctual, friendly, handled the registration queue really well.')"
  ).run(randomUUID(), hireCompletedId, company1, vol1);
  db.prepare(
    "INSERT INTO reviews (id, hire_id, from_user_id, to_user_id, rating, comment) VALUES (?, ?, ?, ?, 5, 'Well organised, paid on time, clear instructions.')"
  ).run(randomUUID(), hireCompletedId, vol1, company1);

  // ---- Open roles on the upcoming wedding (event1), with a mix of states ----
  const roleUsher = randomUUID();
  db.prepare(
    `INSERT INTO roles (id, event_id, title, description, count_needed, pay_amount, pay_unit, work_date, status)
     VALUES (?, ?, 'Guest ushers', 'Guide guests to seating across 3 functions.', 4, 2000, 'per_day', '2027-02-14', 'open')`
  ).run(roleUsher, event1);

  const roleAV = randomUUID();
  db.prepare(
    `INSERT INTO roles (id, event_id, title, description, count_needed, pay_amount, pay_unit, work_date, status)
     VALUES (?, ?, 'AV support', 'Run mic handoffs and playlist during the reception.', 1, 3000, 'per_day', '2027-02-14', 'open')`
  ).run(roleAV, event1);

  // vol2 already hired (not yet checked in) for AV support
  const appHiredId = randomUUID();
  db.prepare(
    "INSERT INTO applications (id, role_id, volunteer_user_id, message, status) VALUES (?, ?, ?, ?, 'accepted')"
  ).run(appHiredId, roleAV, vol2, "I've run AV for 10+ weddings, can bring my own mixer.");
  db.prepare("UPDATE roles SET status = 'closed' WHERE id = ?").run(roleAV);
  db.prepare(
    "INSERT INTO hires (id, role_id, application_id, volunteer_user_id, status) VALUES (?, ?, ?, ?, 'hired')"
  ).run(randomUUID(), roleAV, appHiredId, vol2);

  // vol3 and vol5 have pending applications on the usher role, vol4 withdrew interest (rejected)
  const appPending1 = randomUUID();
  db.prepare(
    "INSERT INTO applications (id, role_id, volunteer_user_id, message, status) VALUES (?, ?, ?, ?, 'pending')"
  ).run(appPending1, roleUsher, vol3, "Available for all 3 days, have ushered at 2 weddings before.");
  const appPending2 = randomUUID();
  db.prepare(
    "INSERT INTO applications (id, role_id, volunteer_user_id, message, status) VALUES (?, ?, ?, ?, 'pending')"
  ).run(appPending2, roleUsher, vol5, "First event, but very reliable and a quick learner.");
  db.prepare(
    "INSERT INTO applications (id, role_id, volunteer_user_id, message, status) VALUES (?, ?, ?, ?, 'rejected')"
  ).run(randomUUID(), roleUsher, vol4, "Can only do day 1.");

  // ---- A second, still-open client request for company2/company3 to bid on ----
  const reqOpenId = randomUUID();
  db.prepare(
    `INSERT INTO event_requests (id, client_user_id, event_type, city, preferred_date, guest_count, budget_range, details, status)
     VALUES (?, ?, 'Corporate', 'Goa', '2027-01-10', 150, '₹20L - ₹25L', 'Need a 3-day company offsite planned end to end.', 'open')`
  ).run(reqOpenId, client2);
  db.prepare(
    "INSERT INTO bids (id, request_id, company_user_id, message, quote_amount, status) VALUES (?, ?, ?, ?, ?, 'pending')"
  ).run(randomUUID(), reqOpenId, company3, "We specialise in corporate offsites in Goa, can share a full proposal.", 2200000);

  // An open gig from company3, independent of any client request, so volunteers have more than one option.
  const eventIndependent = randomUUID();
  db.prepare(
    `INSERT INTO events (id, company_user_id, name, event_type, city, event_date, status)
     VALUES (?, ?, 'Product Launch — Lumio', 'Corporate', 'Goa', '2027-01-25', 'upcoming')`
  ).run(eventIndependent, company3);
  db.prepare(
    `INSERT INTO roles (id, event_id, title, description, count_needed, pay_amount, pay_unit, work_date, status)
     VALUES (?, ?, 'Event photographer', 'Cover the launch keynote and after-party.', 1, 8000, 'per_event', '2027-01-25', 'open')`
  ).run(randomUUID(), eventIndependent);

  console.log("Seed complete.");
  console.log("Demo login (all roles, password: demo1234):");
  console.log("  client:    ritika@example.com");
  console.log("  company:   aatifullakhan2210@mail.com (AANova Events)");
  console.log("  volunteer: sneha.k@example.com");
}

if (require.main === module) {
  seed();
}
