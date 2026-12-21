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
  direct?: boolean;
}

export interface VolunteerProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  bio: string;
  skills: string[];
  languages: string[];
  certifications: string[];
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

// ---------- Direct staff hiring ----------

export interface DirectOffer {
  id: string;
  clientUserId: string;
  volunteerUserId: string;
  volunteer: VolunteerProfile | null;
  title: string;
  description: string;
  eventName: string;
  city: string;
  workDate: string | null;
  payAmount: number | null;
  payUnit: "per_event" | "per_day" | "per_hour";
  status: "pending" | "accepted" | "declined";
  createdAt: string;
}

export interface DirectHire {
  id: string;
  offerId: string;
  clientUserId: string;
  volunteerUserId: string;
  title: string;
  eventName: string;
  city: string;
  workDate: string | null;
  payAmount: number | null;
  payUnit: string;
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
  direct: true;
}

// ---------- Vendor marketplace ----------

export type VendorCategory = "venue" | "catering" | "decoration" | "photography" | "sound" | "equipment";

export interface Vendor {
  id: string;
  ownerUserId: string;
  category: VendorCategory;
  name: string;
  description: string;
  city: string;
  priceRange: string;
  contactPhone: string | null;
  rating: number | null;
  ratingCount: number;
  createdAt: string;
}

export interface VendorRequest {
  id: string;
  vendorId: string;
  vendor: Vendor | null;
  requesterUserId: string;
  eventId: string | null;
  message: string;
  status: "pending" | "quoted" | "declined" | "booked";
  quoteAmount: number | null;
  responseMessage: string | null;
  createdAt: string;
}

// ---------- AI event planner ----------

export interface EventPlan {
  note: string;
  eventType: string;
  suggestedRoles: string[];
  budgetRange: string;
  guestCount: number;
  details: string;
}

// ---------- Live event dashboard ----------

export interface EventDashboard {
  event: EventItem;
  summary: {
    totalNeeded: number;
    totalHired: number;
    totalCheckedIn: number;
    fillPercent: number;
    checkinPercent: number;
    noShows: number;
  };
  roles: { id: string; title: string; countNeeded: number; countHired: number; checkedIn: number; noShow: number; status: string }[];
  vendorRequests: { id: string; vendorId: string; status: string; quoteAmount: number | null }[];
  milestones: { id: string; label: string; amount: number; status: string; dueDate: string | null }[];
}

// ---------- Milestone payments (status tracking only, no real money movement) ----------

export interface Milestone {
  id: string;
  eventId: string;
  label: string;
  amount: number;
  status: "pending" | "held" | "released";
  dueDate: string | null;
  releasedAt: string | null;
  createdAt: string;
}

// ---------- Agentic event planning (AI Command Center) ----------

export type WorkflowState =
  | "INQUIRY"
  | "REQUIREMENTS_GATHERING"
  | "PLANNING"
  | "QUOTE_REQUESTS"
  | "PROPOSAL_COMPARISON"
  | "CLIENT_APPROVAL"
  | "BOOKING"
  | "STAFFING"
  | "EVENT_PREPARATION"
  | "EVENT_EXECUTION"
  | "COMPLETION"
  | "FEEDBACK_AND_REPORT"
  | "CANCELLED";

export interface WorkflowHistoryEntry {
  id: string;
  fromState: WorkflowState | null;
  toState: WorkflowState;
  reason: string;
  actor: string;
  createdAt: string;
}

export interface RequestWorkflow {
  state: WorkflowState | null;
  updatedAt: string | null;
  history: WorkflowHistoryEntry[];
}

export interface ApprovalRequest {
  id: string;
  eventRequestId: string | null;
  requestedByAgent: string;
  actionType: string;
  summary: string;
  financialImpact: number | null;
  payload: Record<string, any>;
  status: "pending" | "approved" | "rejected";
  decidedByUserId: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface AgentTask {
  id: string;
  toolName: string;
  input: Record<string, any>;
  output: Record<string, any> | null;
  status: "running" | "completed" | "failed";
  createdAt: string;
}

export type AgentRunStatus = "queued" | "running" | "awaiting_approval" | "completed" | "cancelled" | "failed";

export interface AgentRun {
  id: string;
  status: AgentRunStatus;
  agentName: string;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  tasks: AgentTask[];
}

export interface AgentRunSnapshot {
  runId: string;
  status: AgentRunStatus | "running" | "awaiting_approval" | "completed" | "cancelled";
  pausedAt: string[] | null;
  state: Record<string, any>;
}
