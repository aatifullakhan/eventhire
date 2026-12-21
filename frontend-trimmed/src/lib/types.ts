export type Role = "client" | "company" | "volunteer";

export interface SessionUser {
  id: string;
  role: Role;
  name: string;
  email: string;
}

export type VerificationStatus = "none" | "pending" | "verified" | "rejected";

export interface CompanyProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  companyName: string;
  bio: string;
  services: string[];
  city: string;
  verified: boolean;
  verificationStatus: VerificationStatus;
  rating: number | null;
  ratingCount: number;
  memberSince: string;
}

export interface VolunteerExperience {
  hireId: string;
  role: string;
  eventName: string;
  eventType: string;
  eventDate: string | null;
  company: string;
  completedAt: string;
  checkinPhoto: string | null;
  ratingGiven: number | null;
  ratingComment: string;
}

export interface VolunteerProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  bio: string;
  skills: string[];
  city: string;
  idVerified: boolean;
  idVerificationStatus: VerificationStatus;
  profilePhoto: string | null;
  rating: number | null;
  ratingCount: number;
  memberSince: string;
  experience: VolunteerExperience[];
}

export interface EventRequest {
  id: string;
  clientUserId: string;
  eventType: string;
  city: string;
  preferredDate: string | null;
  guestCount: number | null;
  budgetRange: string | null;
  details: string | null;
  status: "open" | "awarded" | "closed";
  createdAt: string;
  bids?: Bid[];
}

export interface Bid {
  id: string;
  requestId: string;
  companyUserId: string;
  company: CompanyProfile | null;
  message: string;
  quoteAmount: number | null;
  status: "pending" | "accepted" | "rejected";
  createdAt: string;
}

export interface EventItem {
  id: string;
  requestId: string | null;
  companyUserId: string;
  clientUserId: string | null;
  name: string;
  eventType: string;
  city: string;
  eventDate: string | null;
  status: "upcoming" | "completed";
  createdAt: string;
}

export interface RoleItem {
  id: string;
  eventId: string;
  title: string;
  description: string;
  countNeeded: number;
  countHired: number;
  payAmount: number | null;
  payUnit: "per_event" | "per_day" | "per_hour";
  workDate: string | null;
  status: "open" | "closed";
  createdAt: string;
  event?: EventItem;
  company?: CompanyProfile | null;
}

export interface Application {
  id: string;
  roleId: string;
  volunteerUserId: string;
  volunteer?: VolunteerProfile | null;
  message: string;
  status: "pending" | "accepted" | "rejected";
  createdAt: string;
  roleDetail?: RoleItem;
}

export interface Hire {
  id: string;
  roleId: string;
  role: { id: string; title: string; payAmount: number | null; payUnit: string; workDate: string | null };
  event: EventItem;
  company: CompanyProfile | null;
  volunteerUserId: string;
  status: "hired" | "checked_in" | "completed" | "no_show";
  checkinPhoto: string | null;
  checkinAt: string | null;
  completedAt: string | null;
  noShowReason: string | null;
  disputeReason: string | null;
  disputeRaisedBy: string | null;
  disputeRaisedAt: string | null;
  disputeResolvedAt: string | null;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface Message {
  id: string;
  contextType: "bid" | "application";
  contextId: string;
  fromUserId: string;
  fromName: string;
  fromRole: Role | null;
  body: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  type: string;
  body: string;
  linkType: string | null;
  linkId: string | null;
  read: boolean;
  createdAt: string;
}
