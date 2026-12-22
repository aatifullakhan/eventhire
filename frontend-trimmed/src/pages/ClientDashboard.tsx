import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { Bid, EventPlan, EventRequest } from "@/lib/types";
import { StarRating } from "@/components/StarRating";
import { toast } from "sonner";
import { ListSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";
import { ProfileDialog } from "@/components/ProfileDialog";
import { MessageThread } from "@/components/MessageThread";
import { BrowseVolunteers, ClientDirectOffers } from "@/components/DirectHiring";
import { VendorBrowser } from "@/components/VendorMarketplace";
import { AgentCommandCenterDialog } from "@/components/AgentCommandCenter";
import { PageFade } from "@/components/PageFade";
import { Sparkles, Scale } from "lucide-react";

const EVENT_TYPES = ["Wedding", "Corporate", "College", "Other"];

export function ClientDashboard() {
  return (
    <PageFade className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Client dashboard</h1>
        <p className="text-muted-foreground text-sm mt-1">Post requests, compare proposals, hire staff directly, and line up vendors.</p>
      </div>
      <Tabs defaultValue="requests">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="requests">My requests</TabsTrigger>
          <TabsTrigger value="direct-hire">Direct hire</TabsTrigger>
          <TabsTrigger value="vendors">Vendors</TabsTrigger>
        </TabsList>
        <TabsContent value="requests" className="mt-4">
          <MyRequests />
        </TabsContent>
        <TabsContent value="direct-hire" className="mt-4">
          <div className="space-y-6">
            <BrowseVolunteers />
            <div>
              <h3 className="font-medium mb-2">Your direct hiring activity</h3>
              <ClientDirectOffers />
            </div>
          </div>
        </TabsContent>
        <TabsContent value="vendors" className="mt-4">
          <VendorBrowser />
        </TabsContent>
      </Tabs>
    </PageFade>
  );
}

function MyRequests() {
  const [requests, setRequests] = useState<EventRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [eventType, setEventType] = useState("Wedding");
  const [city, setCity] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [guestCount, setGuestCount] = useState("");
  const [budgetRange, setBudgetRange] = useState("");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [planDescription, setPlanDescription] = useState("");
  const [planning, setPlanning] = useState(false);
  const [plan, setPlan] = useState<EventPlan | null>(null);
  const [planOpen, setPlanOpen] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await api.myRequests({ limit: 50 });
      setRequests(res.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!city) return;
    setSubmitting(true);
    try {
      await api.createRequest({
        eventType,
        city,
        preferredDate: preferredDate || null,
        guestCount: guestCount ? Number(guestCount) : null,
        budgetRange: budgetRange || null,
        details: details || null,
      });
      toast.success("Request posted — event companies can now bid on it.");
      setCity("");
      setPreferredDate("");
      setGuestCount("");
      setBudgetRange("");
      setDetails("");
      setShowForm(false);
      load();
    } catch {
      toast.error("Could not post your request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAccept(bidId: string) {
    try {
      await api.acceptBid(bidId);
      toast.success("Company hired! Your event has been created.");
      load();
    } catch {
      toast.error("Could not accept that proposal.");
    }
  }

  async function generatePlan() {
    if (!planDescription.trim()) {
      toast.error("Describe your event first.");
      return;
    }
    setPlanning(true);
    try {
      const res = await api.planEvent({
        description: planDescription.trim(),
        guestCount: guestCount ? Number(guestCount) : undefined,
        city: city || undefined,
      });
      setPlan(res);
      setEventType(res.eventType);
      setBudgetRange(res.budgetRange);
      setDetails(res.details);
    } catch {
      toast.error("Could not generate a plan.");
    } finally {
      setPlanning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight">Your event requests</h2>
          <p className="text-muted-foreground text-sm mt-1">Post what you need and compare proposals from verified event companies.</p>
        </div>
        <Button onClick={() => setShowForm((s) => !s)}>{showForm ? "Cancel" : "Post a new request"}</Button>
      </div>

      {showForm && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>What do you need organised?</CardTitle>
              <Dialog open={planOpen} onOpenChange={setPlanOpen}>
                <DialogTrigger asChild>
                  <Button type="button" size="sm" variant="outline" className="gap-1">
                    <Sparkles className="h-4 w-4" /> Plan with AI
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Describe your event</DialogTitle>
                  </DialogHeader>
                  <p className="text-xs text-muted-foreground">
                    This generates a first-draft plan from a rule-based template — it isn't a live AI model call in this
                    deployment. Review and edit everything before posting.
                  </p>
                  <Textarea
                    placeholder="e.g. A 200-guest wedding reception in Bengaluru in March, need full staffing and decor"
                    value={planDescription}
                    onChange={(e) => setPlanDescription(e.target.value)}
                    rows={3}
                  />
                  <Button onClick={generatePlan} disabled={planning}>
                    {planning ? "Generating..." : "Generate plan"}
                  </Button>
                  {plan && (
                    <div className="text-sm space-y-1 border border-border rounded-[8px] p-3 mt-2">
                      <p>
                        <span className="font-medium">Event type:</span> {plan.eventType}
                      </p>
                      <p>
                        <span className="font-medium">Suggested roles:</span> {plan.suggestedRoles.join(", ")}
                      </p>
                      <p>
                        <span className="font-medium">Budget range:</span> {plan.budgetRange}
                      </p>
                      <Button
                        size="sm"
                        onClick={() => {
                          setPlanOpen(false);
                          setShowForm(true);
                        }}
                      >
                        Use this in the form
                      </Button>
                    </div>
                  )}
                </DialogContent>
              </Dialog>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <Label>Event type</Label>
                  <Select value={eventType} onValueChange={setEventType}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EVENT_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="city">City</Label>
                  <Input id="city" value={city} onChange={(e) => setCity(e.target.value)} required />
                </div>
                <div>
                  <Label htmlFor="date">Preferred date</Label>
                  <Input id="date" type="date" value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="guests">Guest count</Label>
                  <Input id="guests" type="number" value={guestCount} onChange={(e) => setGuestCount(e.target.value)} />
                </div>
              </div>
              <div>
                <Label htmlFor="budget">Budget range</Label>
                <Input id="budget" placeholder="e.g. ₹10L - ₹15L" value={budgetRange} onChange={(e) => setBudgetRange(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="details">Details</Label>
                <Textarea id="details" rows={3} value={details} onChange={(e) => setDetails(e.target.value)} />
              </div>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Posting..." : "Post request"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <ListSkeleton />
      ) : requests.length === 0 ? (
        <EmptyState title="No requests yet" description="Post one above to start getting proposals from event companies." />
      ) : (
        <div className="space-y-4">
          {requests.map((r) => (
            <Card
              key={r.id}
              className={`border-l-4 ${
                r.status === "open" ? "border-l-sage" : r.status === "awarded" ? "border-l-gilt" : "border-l-border"
              }`}
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">
                    {r.eventType} · {r.city}
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <AgentCommandCenterDialog requestId={r.id} requestLabel={`${r.eventType} · ${r.city}`} />
                    <Badge variant={r.status === "open" ? "sage" : r.status === "awarded" ? "gold" : "outline"}>
                      {r.status}
                    </Badge>
                  </div>
                </div>
                <CardDescription>
                  {r.preferredDate && <>Preferred date: {r.preferredDate} · </>}
                  {r.guestCount && <>{r.guestCount} guests · </>}
                  {r.budgetRange}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {r.details && <p className="text-sm mb-3">{r.details}</p>}
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-medium">Proposals ({r.bids?.length ?? 0})</p>
                  {r.bids && r.bids.length > 1 && <CompareBidsDialog bids={r.bids} />}
                </div>
                {!r.bids || r.bids.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No proposals yet — check back soon.</p>
                ) : (
                  <div className="space-y-2">
                    {r.bids.map((b) => (
                      <div key={b.id} className="border border-border rounded-[8px] p-3 flex items-start justify-between gap-3 flex-wrap">
                        <div>
                          <div className="flex items-center gap-2">
                            {b.company ? (
                              <ProfileDialog
                                kind="company"
                                id={b.company.id}
                                trigger={<button className="font-medium underline-offset-2 hover:underline">{b.company.companyName}</button>}
                              />
                            ) : (
                              <span className="font-medium">Unknown company</span>
                            )}
                            {b.company?.verified && (
                              <Badge variant="outline" className="text-xs">
                                Verified
                              </Badge>
                            )}
                            <StarRating rating={b.company?.rating ?? null} count={b.company?.ratingCount} />
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">{b.message}</p>
                          {b.quoteAmount != null && <p className="text-sm font-medium mt-1">Quote: ₹{b.quoteAmount.toLocaleString("en-IN")}</p>}
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <Badge variant={b.status === "accepted" ? "default" : b.status === "rejected" ? "outline" : "secondary"}>
                            {b.status}
                          </Badge>
                          {b.status === "pending" && r.status === "open" && (
                            <Button size="sm" onClick={() => handleAccept(b.id)}>
                              Hire this company
                            </Button>
                          )}
                          <MessageThread contextType="bid" contextId={b.id} triggerLabel="Message" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// Agency comparison: side-by-side view of quotes, ratings, and verification for a request's bids.
function CompareBidsDialog({ bids }: { bids: Bid[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1">
          <Scale className="h-4 w-4" /> Compare
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Compare proposals</DialogTitle>
        </DialogHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left border-b border-border">
                <th className="py-2 pr-3">Company</th>
                <th className="py-2 pr-3">Quote</th>
                <th className="py-2 pr-3">Rating</th>
                <th className="py-2 pr-3">Verified</th>
                <th className="py-2">Message</th>
              </tr>
            </thead>
            <tbody>
              {bids.map((b) => (
                <tr key={b.id} className="border-b border-border/50 align-top">
                  <td className="py-2 pr-3 font-medium">{b.company?.companyName ?? "Unknown"}</td>
                  <td className="py-2 pr-3">{b.quoteAmount != null ? `₹${b.quoteAmount.toLocaleString("en-IN")}` : "—"}</td>
                  <td className="py-2 pr-3">
                    <StarRating rating={b.company?.rating ?? null} count={b.company?.ratingCount} />
                  </td>
                  <td className="py-2 pr-3">{b.company?.verified ? "Yes" : "No"}</td>
                  <td className="py-2 text-muted-foreground max-w-[220px]">{b.message || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
