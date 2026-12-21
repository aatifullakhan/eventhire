import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import type { EventRequest } from "@/lib/types";
import { StarRating } from "@/components/StarRating";
import { toast } from "sonner";
import { ListSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";
import { ProfileDialog } from "@/components/ProfileDialog";
import { MessageThread } from "@/components/MessageThread";

const EVENT_TYPES = ["Wedding", "Corporate", "College", "Other"];

export function ClientDashboard() {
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

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Your event requests</h1>
          <p className="text-muted-foreground text-sm mt-1">Post what you need and compare proposals from verified event companies.</p>
        </div>
        <Button onClick={() => setShowForm((s) => !s)}>{showForm ? "Cancel" : "Post a new request"}</Button>
      </div>

      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle>What do you need organised?</CardTitle>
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
                  <Badge variant={r.status === "open" ? "sage" : r.status === "awarded" ? "gold" : "outline"}>
                    {r.status}
                  </Badge>
                </div>
                <CardDescription>
                  {r.preferredDate && <>Preferred date: {r.preferredDate} · </>}
                  {r.guestCount && <>{r.guestCount} guests · </>}
                  {r.budgetRange}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {r.details && <p className="text-sm mb-3">{r.details}</p>}
                <p className="text-sm font-medium mb-2">Proposals ({r.bids?.length ?? 0})</p>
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
