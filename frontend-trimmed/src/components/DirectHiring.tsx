import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { DirectHire, DirectOffer, VolunteerProfile } from "@/lib/types";
import { StarRating } from "@/components/StarRating";
import { ProfileDialog } from "@/components/ProfileDialog";
import { PhotoCapture } from "@/components/PhotoCapture";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { ListSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";

// ---------- Client side: browse verified volunteers and send a direct offer ----------

export function BrowseVolunteers() {
  const [volunteers, setVolunteers] = useState<VolunteerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [city, setCity] = useState("");
  const [skill, setSkill] = useState("");
  const [offerDrafts, setOfferDrafts] = useState<
    Record<string, { title: string; description: string; eventName: string; city: string; workDate: string; payAmount: string }>
  >({});
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());

  function emptyDraft(defaultCity: string) {
    return { title: "", description: "", eventName: "", city: defaultCity, workDate: "", payAmount: "" };
  }

  function draftErrors(draft: ReturnType<typeof emptyDraft> | undefined): string | null {
    if (!draft || draft.title.trim().length < 3) return "Add a role title (at least 3 characters).";
    if (draft.description.trim().length < 10) return "Add a short description of the job (at least 10 characters).";
    if (!draft.eventName.trim()) return "Add the event name.";
    if (!draft.city.trim()) return "Add the city this job is in.";
    if (!draft.workDate) return "Pick the work date.";
    if (!draft.payAmount || Number(draft.payAmount) <= 0) return "Add the pay amount.";
    return null;
  }

  async function load() {
    setLoading(true);
    try {
      const res = await api.browseVolunteers({ city: city || undefined, skill: skill || undefined, limit: 50 });
      setVolunteers(res.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateDraft(id: string, field: string, value: string, defaultCity: string) {
    setOfferDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? emptyDraft(defaultCity)), [field]: value },
    }));
  }

  async function sendOffer(volunteerId: string) {
    const draft = offerDrafts[volunteerId];
    const error = draftErrors(draft);
    if (error || !draft) {
      toast.error(error ?? "Fill in the offer details first.");
      return;
    }
    try {
      await api.sendDirectOffer(volunteerId, {
        title: draft.title.trim(),
        description: draft.description.trim(),
        eventName: draft.eventName.trim(),
        city: draft.city.trim(),
        workDate: draft.workDate,
        payAmount: Number(draft.payAmount),
      });
      setSentTo((prev) => new Set(prev).add(volunteerId));
      toast.success("Offer sent directly to this volunteer.");
    } catch {
      toast.error("Could not send the offer. Check every field is filled in.");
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
              <Label>Skill</Label>
              <Input placeholder="e.g. photography" value={skill} onChange={(e) => setSkill(e.target.value)} />
            </div>
            <Button onClick={load} className="gap-1">
              <Search className="h-4 w-4" /> Search
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <ListSkeleton />
      ) : volunteers.length === 0 ? (
        <EmptyState title="No verified volunteers match your search" description="Try widening your city or skill filters." />
      ) : (
        volunteers.map((v) => (
          <Card key={v.id}>
            <CardHeader>
              <div className="flex items-center gap-3">
                {v.profilePhoto && <img src={v.profilePhoto} alt="" className="h-10 w-10 rounded-full object-cover border" />}
                <div>
                  <div className="flex items-center gap-2">
                    <ProfileDialog kind="volunteer" id={v.id} trigger={<CardTitle className="text-base cursor-pointer hover:underline">{v.name}</CardTitle>} />
                    {v.idVerified && (
                      <Badge variant="outline" className="text-xs">
                        ID verified
                      </Badge>
                    )}
                  </div>
                  <CardDescription>
                    {v.city} · <StarRating rating={v.rating} count={v.ratingCount} />
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {v.skills.length > 0 && <p className="text-xs text-muted-foreground">Skills: {v.skills.join(", ")}</p>}
              {v.languages.length > 0 && <p className="text-xs text-muted-foreground">Languages: {v.languages.join(", ")}</p>}
              {v.certifications.length > 0 && (
                <p className="text-xs text-muted-foreground">Certifications: {v.certifications.join(", ")}</p>
              )}
              {sentTo.has(v.id) ? (
                <Badge>Offer sent</Badge>
              ) : (
                <div className="grid sm:grid-cols-2 gap-2 pt-1">
                  <Input
                    placeholder="Role title (required)"
                    value={offerDrafts[v.id]?.title ?? ""}
                    onChange={(e) => updateDraft(v.id, "title", e.target.value, v.city)}
                  />
                  <Input
                    placeholder="Event name (required)"
                    value={offerDrafts[v.id]?.eventName ?? ""}
                    onChange={(e) => updateDraft(v.id, "eventName", e.target.value, v.city)}
                  />
                  <Textarea
                    placeholder="Describe the job — what they'll be doing, timings, anything they should know (required)"
                    className="sm:col-span-2"
                    rows={2}
                    value={offerDrafts[v.id]?.description ?? ""}
                    onChange={(e) => updateDraft(v.id, "description", e.target.value, v.city)}
                  />
                  <Input
                    placeholder="City (required)"
                    value={offerDrafts[v.id]?.city ?? v.city}
                    onChange={(e) => updateDraft(v.id, "city", e.target.value, v.city)}
                  />
                  <Input
                    type="date"
                    value={offerDrafts[v.id]?.workDate ?? ""}
                    onChange={(e) => updateDraft(v.id, "workDate", e.target.value, v.city)}
                  />
                  <Input
                    type="number"
                    placeholder="Pay, ₹ (required)"
                    className="sm:col-span-2"
                    value={offerDrafts[v.id]?.payAmount ?? ""}
                    onChange={(e) => updateDraft(v.id, "payAmount", e.target.value, v.city)}
                  />
                  <Button
                    onClick={() => sendOffer(v.id)}
                    disabled={!!draftErrors(offerDrafts[v.id])}
                    className="sm:col-span-2"
                  >
                    Send direct hire offer
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}

export function ClientDirectOffers() {
  const [offers, setOffers] = useState<DirectOffer[]>([]);
  const [hires, setHires] = useState<DirectHire[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [o, h] = await Promise.all([api.myOffersAsClient(), api.myDirectHiresAsClient()]);
      setOffers(o);
      setHires(h);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function complete(hireId: string) {
    try {
      await api.completeDirectHire(hireId);
      toast.success("Marked as completed.");
      load();
    } catch {
      toast.error("Volunteer hasn't checked in yet.");
    }
  }

  if (loading) return <ListSkeleton />;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-medium mb-2">Offers sent</h3>
        {offers.length === 0 ? (
          <EmptyState title="No direct offers yet" description="Browse volunteers above and send one an offer." />
        ) : (
          <div className="space-y-2">
            {offers.map((o) => (
              <Card key={o.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">
                      {o.title} → {o.volunteer?.name}
                    </CardTitle>
                    <Badge variant={o.status === "accepted" ? "default" : o.status === "declined" ? "outline" : "secondary"}>{o.status}</Badge>
                  </div>
                  <CardDescription>
                    {o.eventName} · {o.city} {o.workDate ? `· ${o.workDate}` : ""}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        )}
      </div>
      <div>
        <h3 className="font-medium mb-2">Direct hires</h3>
        {hires.length === 0 ? (
          <EmptyState title="No direct hires yet" description="Once a volunteer accepts your offer, it shows up here." />
        ) : (
          <div className="space-y-2">
            {hires.map((h) => (
              <Card key={h.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{h.title}</CardTitle>
                    <Badge variant={h.status === "completed" ? "gold" : h.status === "checked_in" ? "sage" : "outline"}>
                      {h.status.replace("_", " ")}
                    </Badge>
                  </div>
                  <CardDescription>
                    {h.eventName} · {h.city} {h.workDate ? `· ${h.workDate}` : ""}
                  </CardDescription>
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
                  <DirectHireIssueControls hire={h} onChange={load} />
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- Volunteer side: review incoming offers, manage direct hires ----------

export function VolunteerDirectOffers() {
  const [offers, setOffers] = useState<DirectOffer[]>([]);
  const [hires, setHires] = useState<DirectHire[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [o, h] = await Promise.all([api.myOffersAsVolunteer(), api.myDirectHiresAsVolunteer()]);
      setOffers(o);
      setHires(h);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function accept(id: string) {
    try {
      await api.acceptOffer(id);
      toast.success("Offer accepted — it's now a confirmed job.");
      load();
    } catch {
      toast.error("Could not accept this offer.");
    }
  }

  async function decline(id: string) {
    try {
      await api.declineOffer(id);
      load();
    } catch {
      toast.error("Could not decline this offer.");
    }
  }

  async function checkIn(hireId: string) {
    const photo = photos[hireId];
    if (!photo) {
      toast.error("Take a selfie first.");
      return;
    }
    try {
      await api.directCheckIn(hireId, photo);
      toast.success("Checked in!");
      load();
    } catch {
      toast.error("Could not check in.");
    }
  }

  async function reviewClient(hireId: string) {
    try {
      await api.submitDirectReview(hireId, 5, reviewDrafts[hireId] ?? "");
      toast.success("Thanks for the feedback!");
      load();
    } catch {
      toast.error("Could not submit review.");
    }
  }

  if (loading) return <ListSkeleton />;

  const pending = offers.filter((o) => o.status === "pending");

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-medium mb-2">Direct offers</h3>
        {pending.length === 0 ? (
          <EmptyState title="No pending offers" description="Clients can hire you directly for a job — any offers show up here." />
        ) : (
          <div className="space-y-2">
            {pending.map((o) => (
              <Card key={o.id} className="border-l-4 border-l-sage">
                <CardHeader>
                  <CardTitle className="text-base">{o.title}</CardTitle>
                  <CardDescription>
                    {o.eventName} · {o.city} {o.workDate ? `· ${o.workDate}` : ""}
                    {o.payAmount ? ` · ₹${o.payAmount.toLocaleString("en-IN")} ${o.payUnit.replace("_", " ")}` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {o.description && <p className="text-sm">{o.description}</p>}
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => accept(o.id)}>
                      Accept
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => decline(o.id)}>
                      Decline
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
      <div>
        <h3 className="font-medium mb-2">Direct hires</h3>
        {hires.length === 0 ? (
          <EmptyState title="No direct jobs yet" description="Accept an offer above to see your direct jobs here." />
        ) : (
          <div className="space-y-2">
            {hires.map((h) => (
              <Card key={h.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{h.title}</CardTitle>
                    <Badge variant={h.status === "completed" ? "gold" : h.status === "checked_in" ? "sage" : "outline"}>
                      {h.status.replace("_", " ")}
                    </Badge>
                  </div>
                  <CardDescription>
                    {h.eventName} · {h.city} {h.workDate ? `· ${h.workDate}` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {h.status === "hired" && (
                    <div className="space-y-2">
                      <PhotoCapture onCapture={(d) => setPhotos((p) => ({ ...p, [h.id]: d }))} />
                      <Button size="sm" onClick={() => checkIn(h.id)} disabled={!photos[h.id]}>
                        Confirm check-in
                      </Button>
                    </div>
                  )}
                  {h.status === "completed" && (
                    <div className="flex gap-2 items-center">
                      <Input
                        placeholder="Rate this client (optional note)"
                        value={reviewDrafts[h.id] ?? ""}
                        onChange={(e) => setReviewDrafts((p) => ({ ...p, [h.id]: e.target.value }))}
                      />
                      <Button size="sm" onClick={() => reviewClient(h.id)}>
                        Submit review
                      </Button>
                    </div>
                  )}
                  <DirectHireIssueControls hire={h} onChange={load} />
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- Shared: dispute + no-show controls for a direct hire ----------

function DirectHireIssueControls({ hire, onChange }: { hire: DirectHire; onChange: () => void }) {
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);

  async function raise() {
    if (!reason.trim()) {
      toast.error("Describe the issue first.");
      return;
    }
    try {
      await api.raiseDirectDispute(hire.id, reason.trim());
      toast.success("Issue raised.");
      setOpen(false);
      setReason("");
      onChange();
    } catch {
      toast.error("Could not raise the issue.");
    }
  }

  async function resolve() {
    try {
      await api.resolveDirectDispute(hire.id);
      toast.success("Marked resolved.");
      onChange();
    } catch {
      toast.error("Could not resolve.");
    }
  }

  async function markNoShow() {
    try {
      await api.directHireNoShow(hire.id, reason.trim() || undefined);
      toast.success("Marked as a no-show.");
      setOpen(false);
      onChange();
    } catch {
      toast.error("Could not mark no-show.");
    }
  }

  return (
    <div className="flex flex-wrap gap-2 items-center pt-1">
      {hire.disputeReason && !hire.disputeResolvedAt && (
        <div className="w-full text-xs text-muted-foreground bg-muted/50 rounded-[6px] p-2">
          Issue raised: {hire.disputeReason}
          <Button size="sm" variant="outline" className="ml-2" onClick={resolve}>
            Mark resolved
          </Button>
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline">
            Raise an issue
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Raise an issue on "{hire.title}"</DialogTitle>
          </DialogHeader>
          <Textarea placeholder="What went wrong?" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
          <div className="flex gap-2 justify-end pt-2">
            {hire.status !== "completed" && hire.status !== "no_show" && (
              <Button size="sm" variant="outline" onClick={markNoShow}>
                Mark as no-show
              </Button>
            )}
            <Button size="sm" onClick={raise}>
              Submit issue
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {hire.status === "no_show" && <EmergencyReplacements hireId={hire.id} />}
    </div>
  );
}

// ---------- Emergency staff replacement: ranked shortlist after a no-show ----------

export function EmergencyReplacements({ hireId, direct = true }: { hireId: string; direct?: boolean }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<VolunteerProfile[]>([]);

  async function load() {
    setLoading(true);
    try {
      const res = direct ? await api.suggestReplacementsForDirectHire(hireId) : await api.suggestReplacementsForHire(hireId);
      setSuggestions(res.items);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) load();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Find a replacement
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Suggested replacements</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Ranked by rating and verification — reach out to one directly since this platform doesn't send automatic offers yet.
        </p>
        {loading ? (
          <ListSkeleton rows={3} />
        ) : suggestions.length === 0 ? (
          <EmptyState title="No available matches found" description="Try widening the city, or check back later." />
        ) : (
          <div className="space-y-2">
            {suggestions.map((v) => (
              <Card key={v.id}>
                <CardContent className="pt-4 flex items-center justify-between">
                  <div>
                    <ProfileDialog kind="volunteer" id={v.id} trigger={<span className="font-medium cursor-pointer hover:underline">{v.name}</span>} />
                    <p className="text-xs text-muted-foreground">
                      {v.city} · <StarRating rating={v.rating} count={v.ratingCount} />
                    </p>
                  </div>
                  {v.idVerified && (
                    <Badge variant="outline" className="text-xs">
                      Verified
                    </Badge>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
