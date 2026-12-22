import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { Application, CompanyProfile, EventItem, EventRequest, Hire, RoleItem } from "@/lib/types";
import { StarRating } from "@/components/StarRating";
import { toast } from "sonner";
import { Search, BadgeCheck } from "lucide-react";
import { PageFade } from "@/components/PageFade";
import { ListSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";
import { MessageThread } from "@/components/MessageThread";
import { HireIssueControls } from "@/components/HireIssueControls";
import { PhotoCapture } from "@/components/PhotoCapture";
import { useAuth } from "@/lib/auth-context";
import { CompanyVendorPanel } from "@/components/VendorMarketplace";
import { EmergencyReplacements } from "@/components/DirectHiring";
import { EventDashboardDialog } from "@/components/EventDashboard";
import { ApprovalsPanel } from "@/components/ApprovalsPanel";

function EventRolesPanel({ event }: { event: EventItem }) {
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [countNeeded, setCountNeeded] = useState("1");
  const [payAmount, setPayAmount] = useState("");
  const [payUnit, setPayUnit] = useState("per_event");
  const [workDate, setWorkDate] = useState("");
  const [applicationsByRole, setApplicationsByRole] = useState<Record<string, Application[]>>({});

  async function load() {
    setLoading(true);
    try {
      const data = await api.eventRoles(event.id);
      setRoles(data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  async function loadApplications(roleId: string) {
    const apps = await api.roleApplications(roleId);
    setApplicationsByRole((prev) => ({ ...prev, [roleId]: apps }));
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    if (!title) return;
    try {
      await api.createRole(event.id, {
        title,
        description,
        countNeeded: Number(countNeeded) || 1,
        payAmount: payAmount ? Number(payAmount) : null,
        payUnit,
        workDate: workDate || null,
      });
      toast.success("Role posted — volunteers can now apply.");
      setTitle("");
      setDescription("");
      setCountNeeded("1");
      setPayAmount("");
      setWorkDate("");
      setShowForm(false);
      load();
    } catch {
      toast.error("Could not post the role.");
    }
  }

  async function handleAccept(appId: string, roleId: string) {
    try {
      await api.acceptApplication(appId);
      toast.success("Volunteer hired for this role.");
      loadApplications(roleId);
      load();
    } catch {
      toast.error("Could not accept that application.");
    }
  }

  async function handleReject(appId: string, roleId: string) {
    try {
      await api.rejectApplication(appId);
      loadApplications(roleId);
    } catch {
      toast.error("Could not reject that application.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Roles for this event</h3>
        <Button size="sm" variant="outline" onClick={() => setShowForm((s) => !s)}>
          {showForm ? "Cancel" : "Post a role"}
        </Button>
      </div>

      {showForm && (
        <Card>
          <CardContent className="pt-4">
            <form onSubmit={handleCreateRole} className="space-y-3">
              <div>
                <Label>Role title</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Guest ushers" required />
              </div>
              <div>
                <Label>Description</Label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <Label>People needed</Label>
                  <Input type="number" min={1} value={countNeeded} onChange={(e) => setCountNeeded(e.target.value)} />
                </div>
                <div>
                  <Label>Pay amount (₹)</Label>
                  <Input type="number" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
                </div>
                <div>
                  <Label>Pay unit</Label>
                  <Select value={payUnit} onValueChange={setPayUnit}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="per_event">per event</SelectItem>
                      <SelectItem value="per_day">per day</SelectItem>
                      <SelectItem value="per_hour">per hour</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label>Work date</Label>
                <Input type="date" value={workDate} onChange={(e) => setWorkDate(e.target.value)} />
              </div>
              <Button type="submit">Post role</Button>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <ListSkeleton rows={2} />
      ) : roles.length === 0 ? (
        <EmptyState title="No roles posted yet" description="Post a role so volunteers can apply for this event." />
      ) : (
        roles.map((role) => (
          <Card key={role.id} className={`border-l-4 ${role.status === "open" ? "border-l-sage" : "border-l-border"}`}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{role.title}</CardTitle>
                <Badge variant={role.status === "open" ? "sage" : "outline"}>
                  {role.countHired}/{role.countNeeded} hired · {role.status}
                </Badge>
              </div>
              <CardDescription>
                {role.payAmount ? `₹${role.payAmount.toLocaleString("en-IN")} ${role.payUnit.replace("_", " ")}` : "Unpaid"}
                {role.workDate ? ` · ${role.workDate}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Dialog onOpenChange={(open) => open && loadApplications(role.id)}>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline">
                    View applicants
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-h-[80vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Applicants for {role.title}</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3">
                    {(applicationsByRole[role.id] ?? []).length === 0 && (
                      <p className="text-sm text-muted-foreground">No applications yet.</p>
                    )}
                    {(applicationsByRole[role.id] ?? []).map((app) => (
                      <div key={app.id} className="border border-border rounded-[8px] p-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {app.volunteer?.profilePhoto && (
                              <img
                                src={app.volunteer.profilePhoto}
                                alt=""
                                className="h-6 w-6 rounded-full object-cover border"
                              />
                            )}
                            <span className="font-medium">{app.volunteer?.name}</span>
                            {app.volunteer?.idVerified && (
                              <Badge variant="outline" className="text-xs">
                                ID verified
                              </Badge>
                            )}
                            <StarRating rating={app.volunteer?.rating ?? null} count={app.volunteer?.ratingCount} />
                          </div>
                          <Badge variant={app.status === "accepted" ? "default" : app.status === "rejected" ? "outline" : "secondary"}>
                            {app.status}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground mt-1">{app.message}</p>
                        {app.volunteer?.skills && app.volunteer.skills.length > 0 && (
                          <p className="text-xs text-muted-foreground mt-1">Skills: {app.volunteer.skills.join(", ")}</p>
                        )}
                        {app.volunteer && app.volunteer.experience.length > 0 && (
                          <p className="text-xs text-muted-foreground mt-1">
                            {app.volunteer.experience.length} past verified job{app.volunteer.experience.length > 1 ? "s" : ""} on record
                          </p>
                        )}
                        <div className="flex gap-2 mt-2 flex-wrap">
                          {app.status === "pending" && (
                            <>
                              <Button size="sm" onClick={() => handleAccept(app.id, role.id)}>
                                Hire
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => handleReject(app.id, role.id)}>
                                Decline
                              </Button>
                            </>
                          )}
                          <MessageThread contextType="application" contextId={app.id} triggerLabel="Message" />
                        </div>
                      </div>
                    ))}
                  </div>
                </DialogContent>
              </Dialog>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}

function Marketplace() {
  const [requests, setRequests] = useState<EventRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [bidDrafts, setBidDrafts] = useState<Record<string, { message: string; quoteAmount: string }>>({});
  const [city, setCity] = useState("");
  const [eventType, setEventType] = useState("");

  async function load() {
    setLoading(true);
    try {
      const res = await api.openRequests({ city: city || undefined, eventType: eventType || undefined, limit: 50 });
      setRequests(res.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateDraft(id: string, field: "message" | "quoteAmount", value: string) {
    setBidDrafts((prev) => {
      const current = prev[id] ?? { message: "", quoteAmount: "" };
      return { ...prev, [id]: { ...current, [field]: value } };
    });
  }

  async function submitBid(requestId: string) {
    const draft = bidDrafts[requestId] ?? { message: "", quoteAmount: "" };
    try {
      await api.submitBid(requestId, {
        message: draft.message,
        quoteAmount: draft.quoteAmount ? Number(draft.quoteAmount) : null,
      });
      toast.success("Proposal submitted.");
      load();
    } catch {
      toast.error("Could not submit your proposal.");
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="pt-4">
          <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
            <div>
              <Label>City</Label>
              <Input placeholder="e.g. Bengaluru" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div>
              <Label>Event type</Label>
              <Select value={eventType} onValueChange={setEventType}>
                <SelectTrigger>
                  <SelectValue placeholder="Any" />
                </SelectTrigger>
                <SelectContent>
                  {["Wedding", "Corporate", "College", "Other"].map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button onClick={load} className="gap-1">
              <Search className="h-4 w-4" /> Search
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <ListSkeleton />
      ) : requests.length === 0 ? (
        <EmptyState title="No open client requests match your search" description="Try clearing filters or check back soon." />
      ) : (
        requests.map((r) => (
          <Card key={r.id}>
            <CardHeader>
              <CardTitle className="text-base">
                {r.eventType} · {r.city}
              </CardTitle>
              <CardDescription>
                {r.preferredDate && <>{r.preferredDate} · </>}
                {r.guestCount && <>{r.guestCount} guests · </>}
                {r.budgetRange}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {r.details && <p className="text-sm">{r.details}</p>}
              <div className="grid sm:grid-cols-[1fr_140px_auto] gap-2">
                <Input
                  placeholder="Message to the client"
                  value={bidDrafts[r.id]?.message ?? ""}
                  onChange={(e) => updateDraft(r.id, "message", e.target.value)}
                />
                <Input
                  type="number"
                  placeholder="Quote ₹"
                  value={bidDrafts[r.id]?.quoteAmount ?? ""}
                  onChange={(e) => updateDraft(r.id, "quoteAmount", e.target.value)}
                />
                <Button onClick={() => submitBid(r.id)}>Submit proposal</Button>
              </div>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}

function MyEvents() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [eventType, setEventType] = useState("Corporate");
  const [city, setCity] = useState("");
  const [eventDate, setEventDate] = useState("");

  async function load() {
    setLoading(true);
    try {
      setEvents(await api.myEvents());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name || !city) return;
    try {
      await api.createEvent({ name, eventType, city, eventDate: eventDate || null });
      toast.success("Event created.");
      setName("");
      setCity("");
      setEventDate("");
      setShowForm(false);
      load();
    } catch {
      toast.error("Could not create the event.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={() => setShowForm((s) => !s)}>
          {showForm ? "Cancel" : "Create an event directly"}
        </Button>
      </div>

      {showForm && (
        <Card>
          <CardContent className="pt-4">
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <Label>Event name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <Label>Type</Label>
                  <Select value={eventType} onValueChange={setEventType}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["Wedding", "Corporate", "College", "Other"].map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>City</Label>
                  <Input value={city} onChange={(e) => setCity(e.target.value)} required />
                </div>
                <div>
                  <Label>Date</Label>
                  <Input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
                </div>
              </div>
              <Button type="submit">Create event</Button>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <ListSkeleton rows={2} />
      ) : events.length === 0 ? (
        <EmptyState title="No events yet" description="Win a client proposal or create one directly to get started." />
      ) : (
        events.map((ev) => (
          <Card key={ev.id} className={`border-l-4 ${ev.status === "upcoming" ? "border-l-gilt" : "border-l-border"}`}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{ev.name}</CardTitle>
                <div className="flex items-center gap-2">
                  <Badge variant={ev.status === "upcoming" ? "gold" : "outline"}>{ev.status}</Badge>
                  <EventDashboardDialog eventId={ev.id} eventName={ev.name} />
                </div>
              </div>
              <CardDescription>
                {ev.eventType} · {ev.city}
                {ev.eventDate ? ` · ${ev.eventDate}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <EventRolesPanel event={ev} />
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}

function HiresPanel() {
  const [hires, setHires] = useState<Hire[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { rating: string; comment: string }>>({});

  async function load() {
    setLoading(true);
    try {
      const res = await api.companyHires({ limit: 50 });
      setHires(res.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function complete(hireId: string) {
    try {
      await api.completeHire(hireId);
      toast.success("Marked as completed.");
      load();
    } catch {
      toast.error("Volunteer hasn't checked in yet.");
    }
  }

  async function submitReview(hireId: string) {
    const draft = reviewDrafts[hireId] ?? { rating: "5", comment: "" };
    try {
      await api.submitReview(hireId, Number(draft.rating), draft.comment);
      toast.success("Review submitted.");
      load();
    } catch {
      toast.error("Could not submit review (maybe already reviewed).");
    }
  }

  if (loading) return <ListSkeleton />;
  if (hires.length === 0) return <EmptyState title="No hires yet" description="Hire a volunteer from an applicant list to see it here." />;

  return (
    <div className="space-y-3">
      {hires.map((h) => (
        <Card key={h.id}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">{h.role.title}</CardTitle>
              <Badge variant={h.status === "completed" ? "default" : h.status === "checked_in" ? "secondary" : "outline"}>
                {h.status.replace("_", " ")}
              </Badge>
            </div>
            <CardDescription>{h.event.name}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {h.checkinPhoto && (
              <div className="flex items-center gap-2">
                <img src={h.checkinPhoto} alt="Check-in" className="h-12 w-12 rounded-full object-cover border" />
                <span className="text-xs text-muted-foreground">Checked in {h.checkinAt}</span>
              </div>
            )}
            {h.status === "checked_in" && (
              <Button size="sm" onClick={() => complete(h.id)}>
                Mark job complete
              </Button>
            )}
            {h.status === "completed" && (
              <div className="grid sm:grid-cols-[100px_1fr_auto] gap-2 items-start pt-1">
                <Select
                  value={reviewDrafts[h.id]?.rating ?? "5"}
                  onValueChange={(v) => setReviewDrafts((p) => ({ ...p, [h.id]: { comment: p[h.id]?.comment ?? "", rating: v } }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[5, 4, 3, 2, 1].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n} star{n > 1 ? "s" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  placeholder="Rate this volunteer..."
                  value={reviewDrafts[h.id]?.comment ?? ""}
                  onChange={(e) => setReviewDrafts((p) => ({ ...p, [h.id]: { rating: p[h.id]?.rating ?? "5", comment: e.target.value } }))}
                />
                <Button size="sm" onClick={() => submitReview(h.id)}>
                  Submit rating
                </Button>
              </div>
            )}
            <HireIssueControls hire={h} canMarkNoShow onChange={load} />
            {h.status === "no_show" && (
              <div className="pt-1">
                <EmergencyReplacements hireId={h.id} direct={false} />
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function CompanySettings() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [note, setNote] = useState("");
  const [docPhoto, setDocPhoto] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function load() {
    if (user) setProfile(await api.companyProfile(user.id));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function submit() {
    if (!note.trim()) {
      toast.error("Add a short note about your company for review.");
      return;
    }
    setSubmitting(true);
    try {
      await api.submitCompanyVerification({ note: note.trim(), docPhoto: docPhoto ?? undefined });
      toast.success("Submitted for review.");
      load();
    } catch {
      toast.error("Could not submit for verification.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!profile) return <ListSkeleton rows={1} />;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">{profile.companyName}</CardTitle>
          {profile.verified && (
            <Badge variant="outline" className="gap-1">
              <BadgeCheck className="h-3 w-3" /> Verified
            </Badge>
          )}
        </div>
        <CardDescription>
          {profile.verificationStatus === "pending"
            ? "Your company verification is pending review."
            : profile.verificationStatus === "verified"
              ? "Your company has been verified."
              : profile.verificationStatus === "rejected"
                ? "Your last submission was declined — you can resubmit below."
                : "Submit your company details for verification to build client trust."}
        </CardDescription>
      </CardHeader>
      {profile.verificationStatus !== "verified" && (
        <CardContent className="space-y-3">
          <div>
            <Label>Note for reviewers</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Registration details, GST number, etc." />
          </div>
          <div>
            <Label className="block mb-1">Supporting document photo (optional)</Label>
            <PhotoCapture onCapture={setDocPhoto} label="Capture or upload document" initialPreview={docPhoto} />
          </div>
          <Button size="sm" onClick={submit} disabled={submitting}>
            {submitting ? "Submitting..." : "Submit for review"}
          </Button>
        </CardContent>
      )}
    </Card>
  );
}

export function CompanyDashboard() {
  return (
    <PageFade className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Company dashboard</h1>
        <p className="text-muted-foreground text-sm mt-1">Win client work, plan events, and hire verified volunteers or staff.</p>
      </div>
      <Tabs defaultValue="marketplace">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="marketplace">Marketplace</TabsTrigger>
          <TabsTrigger value="events">My events</TabsTrigger>
          <TabsTrigger value="hires">Hires</TabsTrigger>
          <TabsTrigger value="vendors">Vendors</TabsTrigger>
          <TabsTrigger value="approvals">Approvals</TabsTrigger>
          <TabsTrigger value="settings">Verification</TabsTrigger>
        </TabsList>
        <TabsContent value="marketplace" className="mt-4">
          <Marketplace />
        </TabsContent>
        <TabsContent value="events" className="mt-4">
          <MyEvents />
        </TabsContent>
        <TabsContent value="hires" className="mt-4">
          <HiresPanel />
        </TabsContent>
        <TabsContent value="vendors" className="mt-4">
          <CompanyVendorPanel />
        </TabsContent>
        <TabsContent value="approvals" className="mt-4">
          <div className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold tracking-tight">Agent approvals</h2>
              <p className="text-muted-foreground text-sm mt-1">
                Budget and safety decisions the planning agents flagged on events you're running.
              </p>
            </div>
            <ApprovalsPanel />
          </div>
        </TabsContent>
        <TabsContent value="settings" className="mt-4">
          <CompanySettings />
        </TabsContent>
      </Tabs>
    </PageFade>
  );
}
