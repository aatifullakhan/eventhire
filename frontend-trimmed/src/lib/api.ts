import type {
  AgentRun,
  AgentRunSnapshot,
  ApprovalRequest,
  Application,
  Bid,
  CompanyProfile,
  DirectHire,
  DirectOffer,
  EventDashboard,
  EventItem,
  EventPlan,
  EventRequest,
  Hire,
  Message,
  Milestone,
  Notification,
  Paginated,
  RequestWorkflow,
  RoleItem,
  SessionUser,
  Vendor,
  VendorRequest,
  VolunteerProfile,
} from "./types";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:4100";

const TOKEN_KEY = "eventhire_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

function qs(params?: Record<string, string | number | undefined | null>) {
  if (!params) return "";
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "");
  if (entries.length === 0) return "";
  return "?" + entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&");
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/api${path}`, { ...options, headers });
  if (!res.ok) {
    let body: any = {};
    try {
      body = await res.json();
    } catch {
      /* ignore */
    }
    throw new ApiError(body?.error || `request_failed_${res.status}`, res.status, body);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export class ApiError extends Error {
  status: number;
  body: any;
  constructor(message: string, status: number, body: any) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export const api = {
  signup: (payload: Record<string, unknown>) =>
    request<{ token: string; user: SessionUser }>("/auth/signup", { method: "POST", body: JSON.stringify(payload) }),
  login: (email: string, password: string) =>
    request<{ token: string; user: SessionUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<{ user: SessionUser }>("/auth/me"),
  googleSignIn: (credential: string, role?: string) =>
    request<{ token: string; user: SessionUser } | { needsRole: true; name: string; email: string }>("/auth/google", {
      method: "POST",
      body: JSON.stringify(role ? { credential, role } : { credential }),
    }),

  // Client
  createRequest: (payload: Record<string, unknown>) =>
    request<EventRequest>("/requests", { method: "POST", body: JSON.stringify(payload) }),
  myRequests: (params?: { limit?: number; offset?: number }) =>
    request<Paginated<EventRequest>>(`/requests/mine${qs(params)}`),
  acceptBid: (bidId: string) => request<{ ok: boolean; event: EventItem }>(`/bids/${bidId}/accept`, { method: "POST" }),

  // Company
  openRequests: (params?: { city?: string; eventType?: string; limit?: number; offset?: number }) =>
    request<Paginated<EventRequest>>(`/requests/open${qs(params)}`),
  submitBid: (requestId: string, payload: Record<string, unknown>) =>
    request<Bid>(`/requests/${requestId}/bids`, { method: "POST", body: JSON.stringify(payload) }),
  myEvents: () => request<EventItem[]>("/companies/me/events"),
  createEvent: (payload: Record<string, unknown>) =>
    request<EventItem>("/events", { method: "POST", body: JSON.stringify(payload) }),
  eventRoles: (eventId: string) => request<RoleItem[]>(`/events/${eventId}/roles`),
  createRole: (eventId: string, payload: Record<string, unknown>) =>
    request<RoleItem>(`/events/${eventId}/roles`, { method: "POST", body: JSON.stringify(payload) }),
  roleApplications: (roleId: string) => request<Application[]>(`/roles/${roleId}/applications`),
  acceptApplication: (appId: string) => request<{ ok: boolean; hire: Hire }>(`/applications/${appId}/accept`, { method: "POST" }),
  rejectApplication: (appId: string) => request(`/applications/${appId}/reject`, { method: "POST" }),
  companyHires: (params?: { limit?: number; offset?: number }) =>
    request<Paginated<Hire>>(`/companies/me/hires${qs(params)}`),
  completeHire: (hireId: string) => request<{ ok: boolean; hire: Hire }>(`/hires/${hireId}/complete`, { method: "POST" }),
  markNoShow: (hireId: string, reason?: string) =>
    request<{ ok: boolean; hire: Hire }>(`/hires/${hireId}/no-show`, { method: "POST", body: JSON.stringify({ reason }) }),
  submitCompanyVerification: (payload: { note: string; docPhoto?: string }) =>
    request<{ ok: boolean; profile: CompanyProfile }>("/companies/me/verification", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Volunteer
  openRoles: (params?: { city?: string; minPay?: number; maxPay?: number; limit?: number; offset?: number }) =>
    request<Paginated<RoleItem>>(`/roles/open${qs(params)}`),
  applyToRole: (roleId: string, payload: Record<string, unknown>) =>
    request<Application>(`/roles/${roleId}/apply`, { method: "POST", body: JSON.stringify(payload) }),
  myApplications: (params?: { limit?: number; offset?: number }) =>
    request<Paginated<Application>>(`/volunteers/me/applications${qs(params)}`),
  myHires: (params?: { limit?: number; offset?: number }) => request<Paginated<Hire>>(`/volunteers/me/hires${qs(params)}`),
  checkIn: (hireId: string, photo: string) =>
    request<{ ok: boolean; hire: Hire }>(`/hires/${hireId}/checkin`, { method: "POST", body: JSON.stringify({ photo }) }),
  updateProfilePhoto: (photo: string) =>
    request<{ ok: boolean; profile: VolunteerProfile }>("/volunteers/me/photo", {
      method: "POST",
      body: JSON.stringify({ photo }),
    }),
  submitVolunteerVerification: (payload: { docType: string; docNumber: string; docPhoto: string }) =>
    request<{ ok: boolean; profile: VolunteerProfile }>("/volunteers/me/verification", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Disputes (either side)
  raiseDispute: (hireId: string, reason: string) =>
    request<{ ok: boolean; hire: Hire }>(`/hires/${hireId}/dispute`, { method: "POST", body: JSON.stringify({ reason }) }),
  resolveDispute: (hireId: string) =>
    request<{ ok: boolean; hire: Hire }>(`/hires/${hireId}/dispute/resolve`, { method: "POST" }),

  // Reviews
  submitReview: (hireId: string, rating: number, comment: string) =>
    request("/reviews", { method: "POST", body: JSON.stringify({ hireId, rating, comment }) }),

  // Public profiles
  companyProfile: (id: string) => request<CompanyProfile>(`/companies/${id}`),
  volunteerProfile: (id: string) => request<VolunteerProfile>(`/volunteers/${id}`),
  allCompanies: () => request<CompanyProfile[]>("/companies"),

  // Messaging
  listMessages: (contextType: "bid" | "application", contextId: string) =>
    request<Message[]>(`/messages/${contextType}/${contextId}`),
  sendMessage: (contextType: "bid" | "application", contextId: string, body: string) =>
    request<Message>(`/messages/${contextType}/${contextId}`, { method: "POST", body: JSON.stringify({ body }) }),

  // Notifications
  notifications: (params?: { limit?: number; offset?: number }) =>
    request<Paginated<Notification> & { unread: number }>(`/notifications${qs(params)}`),
  markNotificationRead: (id: string) => request(`/notifications/${id}/read`, { method: "POST" }),
  markAllNotificationsRead: () => request("/notifications/read-all", { method: "POST" }),

  // Worker skill profiles (languages, certifications, on top of existing skills/bio/city)
  updateVolunteerSkills: (payload: {
    skills?: string;
    languages?: string;
    certifications?: string;
    bio?: string;
    city?: string;
  }) =>
    request<{ ok: boolean; profile: VolunteerProfile }>("/volunteers/me/skills", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Direct staff hiring -- client hires a named volunteer directly
  browseVolunteers: (params?: { city?: string; skill?: string; limit?: number; offset?: number }) =>
    request<Paginated<VolunteerProfile>>(`/volunteers${qs(params)}`),
  sendDirectOffer: (volunteerId: string, payload: Record<string, unknown>) =>
    request<DirectOffer>(`/volunteers/${volunteerId}/offers`, { method: "POST", body: JSON.stringify(payload) }),
  myOffersAsClient: () => request<DirectOffer[]>("/clients/me/offers"),
  myOffersAsVolunteer: () => request<DirectOffer[]>("/volunteers/me/offers"),
  acceptOffer: (offerId: string) => request<{ ok: boolean; hire: DirectHire }>(`/offers/${offerId}/accept`, { method: "POST" }),
  declineOffer: (offerId: string) => request<{ ok: boolean }>(`/offers/${offerId}/decline`, { method: "POST" }),
  myDirectHiresAsClient: () => request<DirectHire[]>("/clients/me/direct-hires"),
  myDirectHiresAsVolunteer: () => request<DirectHire[]>("/volunteers/me/direct-hires"),
  directCheckIn: (hireId: string, photo: string) =>
    request<{ ok: boolean; hire: DirectHire }>(`/direct-hires/${hireId}/checkin`, {
      method: "POST",
      body: JSON.stringify({ photo }),
    }),
  completeDirectHire: (hireId: string) =>
    request<{ ok: boolean; hire: DirectHire }>(`/direct-hires/${hireId}/complete`, { method: "POST" }),
  directHireNoShow: (hireId: string, reason?: string) =>
    request<{ ok: boolean; hire: DirectHire }>(`/direct-hires/${hireId}/no-show`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  raiseDirectDispute: (hireId: string, reason: string) =>
    request<{ ok: boolean; hire: DirectHire }>(`/direct-hires/${hireId}/dispute`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  resolveDirectDispute: (hireId: string) =>
    request<{ ok: boolean; hire: DirectHire }>(`/direct-hires/${hireId}/dispute/resolve`, { method: "POST" }),
  submitDirectReview: (directHireId: string, rating: number, comment: string) =>
    request("/direct-reviews", { method: "POST", body: JSON.stringify({ directHireId, rating, comment }) }),

  // Emergency staff replacement -- ranked shortlist, not an automatic blast
  suggestReplacementsForHire: (hireId: string) => request<{ items: VolunteerProfile[] }>(`/hires/${hireId}/replacements`),
  suggestReplacementsForDirectHire: (hireId: string) =>
    request<{ items: VolunteerProfile[] }>(`/direct-hires/${hireId}/replacements`),

  // Vendor marketplace
  listVendors: (params?: { category?: string; city?: string; limit?: number; offset?: number }) =>
    request<Paginated<Vendor> & { categories: string[] }>(`/vendors${qs(params)}`),
  createVendor: (payload: Record<string, unknown>) => request<Vendor>("/vendors", { method: "POST", body: JSON.stringify(payload) }),
  myVendors: () => request<Vendor[]>("/vendors/me/mine"),
  requestVendorQuote: (vendorId: string, payload: Record<string, unknown>) =>
    request<VendorRequest>(`/vendors/${vendorId}/requests`, { method: "POST", body: JSON.stringify(payload) }),
  myVendorIncomingRequests: () => request<VendorRequest[]>("/vendors/me/requests"),
  myVendorRequestsSent: () => request<VendorRequest[]>("/vendor-requests/mine"),
  respondToVendorRequest: (requestId: string, payload: Record<string, unknown>) =>
    request<{ ok: boolean; request: VendorRequest }>(`/vendor-requests/${requestId}/respond`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // AI event planner (rule-based first draft, not a live model call)
  planEvent: (payload: { description: string; guestCount?: number; city?: string }) =>
    request<EventPlan>("/ai/plan-event", { method: "POST", body: JSON.stringify(payload) }),

  // Live event dashboard (polling)
  eventDashboard: (eventId: string) => request<EventDashboard>(`/events/${eventId}/dashboard`),

  // Milestone payments -- status tracking only, no payment processor wired up
  eventMilestones: (eventId: string) => request<Milestone[]>(`/events/${eventId}/milestones`),
  createMilestone: (eventId: string, payload: Record<string, unknown>) =>
    request<Milestone>(`/events/${eventId}/milestones`, { method: "POST", body: JSON.stringify(payload) }),
  setMilestoneStatus: (milestoneId: string, status: "pending" | "held" | "released") =>
    request<{ ok: boolean; milestone: Milestone }>(`/milestones/${milestoneId}/status`, {
      method: "POST",
      body: JSON.stringify({ status }),
    }),

  // AI Command Center -- agentic planning, approvals, and workflow tracking.
  // These talk only to the Node backend, which proxies run-starts to the
  // Python agent service, so there's one API origin for the frontend to know about.
  startAgentPlan: (requestId: string) => request<AgentRunSnapshot>(`/requests/${requestId}/plan`, { method: "POST" }),
  agentRuns: (requestId: string) => request<AgentRun[]>(`/requests/${requestId}/agent-runs`),
  requestWorkflow: (requestId: string) => request<RequestWorkflow>(`/requests/${requestId}/workflow`),
  approvalsMine: () => request<ApprovalRequest[]>("/approvals/mine"),
  decideApproval: (approvalId: string, approved: boolean) =>
    request<{ ok: boolean; approval: ApprovalRequest; resume: { ok: boolean; status?: string } }>(
      `/approvals/${approvalId}/decide`,
      { method: "POST", body: JSON.stringify({ approved }) }
    ),
};

// Admin (verification review) -- gated by a shared key, not a normal session token.
const ADMIN_KEY_STORAGE = "eventhire_admin_key";
export function getAdminKey(): string | null {
  return sessionStorage.getItem(ADMIN_KEY_STORAGE);
}
export function setAdminKey(key: string) {
  sessionStorage.setItem(ADMIN_KEY_STORAGE, key);
}
export function clearAdminKey() {
  sessionStorage.removeItem(ADMIN_KEY_STORAGE);
}

async function adminRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const key = getAdminKey();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (key) headers["x-admin-key"] = key;
  const res = await fetch(`${API_BASE}/api/admin${path}`, { ...options, headers });
  if (!res.ok) {
    let body: any = {};
    try {
      body = await res.json();
    } catch {
      /* ignore */
    }
    throw new ApiError(body?.error || `request_failed_${res.status}`, res.status, body);
  }
  return res.json();
}

export const adminApi = {
  verifications: () => adminRequest<{ volunteers: VolunteerProfile[]; companies: CompanyProfile[] }>("/verifications"),
  verifyVolunteer: (id: string, status: "verified" | "rejected") =>
    adminRequest(`/volunteers/${id}/verify`, { method: "POST", body: JSON.stringify({ status }) }),
  verifyCompany: (id: string, status: "verified" | "rejected") =>
    adminRequest(`/companies/${id}/verify`, { method: "POST", body: JSON.stringify({ status }) }),
};
