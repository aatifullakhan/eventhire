import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import type { Application, Hire, RoleItem, VolunteerProfile } from "@/lib/types";
import { PhotoCapture } from "@/components/PhotoCapture";
import { StarRating } from "@/components/StarRating";
import { useAuth } from "@/lib/auth-context";
import { PageFade } from "@/components/PageFade";
import { toast } from "sonner";
import { BadgeCheck, Search } from "lucide-react";
import { ListSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";
import { ProfileDialog } from "@/components/ProfileDialog";
import { MessageThread } from "@/components/MessageThread";
import { HireIssueControls } from "@/components/HireIssueControls";
import { VolunteerDirectOffers } from "@/components/DirectHiring";

function OpenGigs() {
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [applied, setApplied] = useState<Set<string>>(new Set());
  const [city, setCity] = useState("");
  const [minPay, setMinPay] = useState("");
  const [maxPay, setMaxPay] = useState("");

  async function load() {
    setLoading(true);
    try {
      const res = await api.openRoles({
        city: city || undefined,
        minPay: minPay ? Number(minPay) : undefined,
        maxPay: maxPay ? Number(maxPay) : undefined,
        limit: 50,
      });
      setRoles(res.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function apply(roleId: string) {
    try {
      await api.applyToRole(roleId, { message: messages[roleId] ?? "" });
      setApplied((prev) => new Set(prev).add(roleId));
      toast.success("Application sent.");
    } catch {
      toast.error("Could not apply — you may have already applied.");
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="pt-4">
          <div className="grid sm:grid-cols-[1fr_140px_140px_auto] gap-2 items-end">
            <div>
              <Label>City</Label>
              <Input placeholder="e.g. Bengaluru" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div>
              <Label>Min pay (₹)</Label>
              <Input type="number" value={minPay} onChange={(e) => setMinPay(e.target.value)} />
            </div>
            <div>
              <Label>Max pay (₹)</Label>
              <Input type="number" value={maxPay} onChange={(e) => setMaxPay(e.target.value)} />
            </div>
            <Button onClick={load} className="gap-1">
              <Search className="h-4 w-4" /> Search
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <ListSkeleton />
      ) : roles.length === 0 ? (
        <EmptyState title="No open gigs match your search" description="Try widening your city or pay range, or check back soon." />
      ) : (
        roles.map((role) => (
          <Card key={role.id} className="border-l-4 border-l-sage">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{role.title}</CardTitle>
                <Badge variant="sage">{role.countNeeded - role.countHired} spot(s) left</Badge>
              </div>
              <CardDescription>
                {role.company && (
                  <ProfileDialog
                    kind="company"
                    id={role.company.id}
                    trigger={<button className="underline-offset-2 hover:underline">{role.company.companyName}</button>}
                  />
                )}{" "}
                · {role.event?.name} · {role.event?.city}
                {role.workDate ? ` · ${role.workDate}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {role.description && <p className="text-sm">{role.description}</p>}
              <p className="text-sm font-medium">
                {role.payAmount ? `₹${role.payAmount.toLocaleString("en-IN")} ${role.payUnit.replace("_", " ")}` : "Unpaid"}
              </p>
              {role.company && (
                <p className="text-xs text-muted-foreground">
                  {role.company.verified ? "Verified company" : "Not yet verified"} ·{" "}
                  <StarRating rating={role.company.rating} count={role.company.ratingCount} />
                </p>
              )}
              {applied.has(role.id) ? (
                <Badge>Applied</Badge>
              ) : (
                <div className="flex gap-2">
                  <Input
                    placeholder="Add a short note (optional)"
                    value={messages[role.id] ?? ""}
                    onChange={(e) => setMessages((p) => ({ ...p, [role.id]: e.target.value }))}
                  />
                  <Button onClick={() => apply(role.id)}>Apply</Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}

function MyApplications() {
  const [apps, setApps] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .myApplications({ limit: 50 })
      .then((res) => setApps(res.items))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <ListSkeleton />;
  if (apps.length === 0)
    return <EmptyState title="No applications yet" description="Apply to an open gig to see it show up here." />;

  return (
    <div className="space-y-3">
      {apps.map((a) => (
        <Card key={a.id}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">{a.roleDetail?.title}</CardTitle>
              <Badge variant={a.status === "accepted" ? "default" : a.status === "rejected" ? "outline" : "secondary"}>{a.status}</Badge>
            </div>
            <CardDescription>
              {a.roleDetail?.company?.companyName} · {a.roleDetail?.event?.name}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MessageThread contextType="application" contextId={a.id} triggerLabel="Message company" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function MyHires() {
  const [hires, setHires] = useState<Hire[]>([]);
  const [loading, setLoading] = useState(true);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>({});

  async function load() {
    setLoading(true);
    try {
      const res = await api.myHires({ limit: 50 });
      setHires(res.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function checkIn(hireId: string) {
    const photo = photos[hireId];
    if (!photo) {
      toast.error("Take a selfie first.");
      return;
    }
    try {
      await api.checkIn(hireId, photo);
      toast.success("Checked in! Have a great event.");
      load();
    } catch {
      toast.error("Could not check in.");
    }
  }

  async function reviewCompany(hireId: string) {
    try {
      await api.submitReview(hireId, 5, reviewDrafts[hireId] ?? "");
      toast.success("Thanks for the feedback!");
      load();
    } catch {
      toast.error("Could not submit review.");
    }
  }

  if (loading) return <ListSkeleton />;
  if (hires.length === 0)
    return <EmptyState title="No confirmed jobs yet" description="Apply to a gig to get your first job lined up." />;

  return (
    <div className="space-y-3">
      {hires.map((h) => (
        <Card
          key={h.id}
          className={`border-l-4 ${
            h.status === "completed" ? "border-l-gilt" : h.status === "checked_in" ? "border-l-sage" : "border-l-border"
          }`}
        >
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">{h.role.title}</CardTitle>
              <Badge variant={h.status === "completed" ? "gold" : h.status === "checked_in" ? "sage" : "outline"}>
                {h.status.replace("_", " ")}
              </Badge>
            </div>
            <CardDescription>
              {h.company?.companyName} · {h.event.name} · {h.role.workDate}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {h.status === "hired" && (
              <div className="space-y-2">
                <PhotoCapture onCapture={(d) => setPhotos((p) => ({ ...p, [h.id]: d }))} />
                <Button size="sm" onClick={() => checkIn(h.id)} disabled={!photos[h.id]}>
                  Confirm check-in
                </Button>
              </div>
            )}
            {h.status === "checked_in" && (
              <p className="text-sm text-muted-foreground">Checked in — waiting for the company to mark the job complete.</p>
            )}
            {h.status === "completed" && (
              <div className="flex gap-2 items-center">
                <Input
                  placeholder="Rate this company (optional note)"
                  value={reviewDrafts[h.id] ?? ""}
                  onChange={(e) => setReviewDrafts((p) => ({ ...p, [h.id]: e.target.value }))}
                />
                <Button size="sm" onClick={() => reviewCompany(h.id)}>
                  Submit review
                </Button>
              </div>
            )}
            <HireIssueControls hire={h} onChange={load} />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function MyProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<VolunteerProfile | null>(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [docType, setDocType] = useState("Aadhaar");
  const [docNumber, setDocNumber] = useState("");
  const [docPhoto, setDocPhoto] = useState<string | null>(null);
  const [submittingVerification, setSubmittingVerification] = useState(false);
  const [editingSkills, setEditingSkills] = useState(false);
  const [skillsDraft, setSkillsDraft] = useState("");
  const [languagesDraft, setLanguagesDraft] = useState("");
  const [certsDraft, setCertsDraft] = useState("");
  const [savingSkills, setSavingSkills] = useState(false);

  async function load() {
    if (user) {
      const p = await api.volunteerProfile(user.id);
      setProfile(p);
      setSkillsDraft(p.skills.join(", "));
      setLanguagesDraft(p.languages.join(", "));
      setCertsDraft(p.certifications.join(", "));
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function savePhoto(photo: string) {
    setSavingPhoto(true);
    try {
      await api.updateProfilePhoto(photo);
      toast.success("Profile photo updated.");
      load();
    } catch {
      toast.error("Could not update your photo.");
    } finally {
      setSavingPhoto(false);
    }
  }

  async function saveSkills() {
    setSavingSkills(true);
    try {
      await api.updateVolunteerSkills({ skills: skillsDraft, languages: languagesDraft, certifications: certsDraft });
      toast.success("Skill profile updated.");
      setEditingSkills(false);
      load();
    } catch {
      toast.error("Could not save your skill profile.");
    } finally {
      setSavingSkills(false);
    }
  }

  async function submitVerification() {
    if (!docNumber || !docPhoto) {
      toast.error("Add a document number and a photo of your ID.");
      return;
    }
    setSubmittingVerification(true);
    try {
      await api.submitVolunteerVerification({ docType, docNumber, docPhoto });
      toast.success("Submitted for review.");
      load();
    } catch {
      toast.error("Could not submit for verification.");
    } finally {
      setSubmittingVerification(false);
    }
  }

  if (!profile) return <ListSkeleton rows={1} />;

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className="h-20 bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--gold))]" />
        <CardContent className="pt-0">
          <div className="flex items-end justify-between -mt-10">
            {profile.profilePhoto ? (
              <img
                src={profile.profilePhoto}
                alt=""
                className="h-20 w-20 rounded-full object-cover ring-4 ring-card"
              />
            ) : (
              <div className="h-20 w-20 rounded-full ring-4 ring-card bg-muted flex items-center justify-center font-display text-xl font-semibold text-muted-foreground">
                {profile.name.charAt(0)}
              </div>
            )}
            <div className="pb-1">
              <StarRating rating={profile.rating} count={profile.ratingCount} />
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <CardTitle>{profile.name}</CardTitle>
            {profile.idVerified && (
              <Badge variant="outline" className="gap-1">
                <BadgeCheck className="h-3 w-3" /> ID verified
              </Badge>
            )}
          </div>
          <CardDescription>
            Volunteer / Staff · {profile.city} · Member since {new Date(profile.memberSince).toLocaleDateString()}
          </CardDescription>

          {profile.bio && <p className="text-sm mt-4 leading-relaxed">{profile.bio}</p>}

          <div className="mt-4">
            <p className="text-xs text-muted-foreground mb-1.5">
              {profile.profilePhoto ? "Update your profile photo" : "Add a profile photo so clients and companies recognise you"}
            </p>
            <PhotoCapture
              onCapture={savePhoto}
              label={profile.profilePhoto ? "Change profile photo" : "Add profile photo"}
              initialPreview={profile.profilePhoto}
            />
            {savingPhoto && <p className="text-xs text-muted-foreground mt-1">Saving...</p>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Skill profile</CardTitle>
            <Button size="sm" variant="outline" onClick={() => setEditingSkills((s) => !s)}>
              {editingSkills ? "Cancel" : "Edit"}
            </Button>
          </div>
          <CardDescription>Verified experience, languages, and certifications that clients and companies see on your profile.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {editingSkills ? (
            <>
              <div>
                <Label>Skills (comma-separated)</Label>
                <Input value={skillsDraft} onChange={(e) => setSkillsDraft(e.target.value)} placeholder="e.g. ushering, photography, sound setup" />
              </div>
              <div>
                <Label>Languages (comma-separated)</Label>
                <Input value={languagesDraft} onChange={(e) => setLanguagesDraft(e.target.value)} placeholder="e.g. Kannada, Hindi, English" />
              </div>
              <div>
                <Label>Certifications (comma-separated)</Label>
                <Input value={certsDraft} onChange={(e) => setCertsDraft(e.target.value)} placeholder="e.g. First Aid, Crowd Management" />
              </div>
              <Button size="sm" onClick={saveSkills} disabled={savingSkills}>
                {savingSkills ? "Saving..." : "Save skill profile"}
              </Button>
            </>
          ) : (
            <>
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Skills</p>
                {profile.skills.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {profile.skills.map((s) => (
                      <Badge key={s} variant="secondary" className="font-normal">
                        {s}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">None added yet</p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Languages</p>
                {profile.languages.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {profile.languages.map((l) => (
                      <Badge key={l} variant="outline" className="font-normal">
                        {l}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">None added yet</p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Certifications</p>
                {profile.certifications.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {profile.certifications.map((c) => (
                      <Badge key={c} variant="outline" className="font-normal">
                        {c}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">None added yet</p>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">ID verification</CardTitle>
          <CardDescription>
            {profile.idVerificationStatus === "pending"
              ? "Your ID is pending review."
              : profile.idVerificationStatus === "verified"
                ? "Your ID has been verified."
                : profile.idVerificationStatus === "rejected"
                  ? "Your last submission was declined — you can resubmit below."
                  : "Submit an ID document so clients and companies can trust your profile."}
          </CardDescription>
        </CardHeader>
        {profile.idVerificationStatus !== "verified" && (
          <CardContent className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>Document type</Label>
                <Input value={docType} onChange={(e) => setDocType(e.target.value)} placeholder="Aadhaar, PAN, etc." />
              </div>
              <div>
                <Label>Document number</Label>
                <Input value={docNumber} onChange={(e) => setDocNumber(e.target.value)} />
              </div>
            </div>
            <div>
              <Label className="block mb-1">Photo of your ID</Label>
              <PhotoCapture onCapture={setDocPhoto} label="Capture or upload ID photo" initialPreview={docPhoto} />
            </div>
            <Button size="sm" onClick={submitVerification} disabled={submittingVerification}>
              {submittingVerification ? "Submitting..." : "Submit for review"}
            </Button>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Experience ({profile.experience.length})</CardTitle>
          <CardDescription>Your verified work history — visible to clients and companies on your profile.</CardDescription>
        </CardHeader>
        <CardContent>
          {profile.experience.length === 0 ? (
            <EmptyState title="No completed jobs yet" description="Complete your first job to start building a verified history." />
          ) : (
            <ol className="space-y-5">
              {profile.experience.map((x) => (
                <li key={x.hireId} className="flex items-start gap-3">
                  {x.checkinPhoto ? (
                    <img src={x.checkinPhoto} alt="" className="h-10 w-10 rounded-full object-cover border shrink-0" />
                  ) : (
                    <div className="h-10 w-10 rounded-full border bg-muted shrink-0" />
                  )}
                  <div className="flex-1 border-b border-border pb-5 last:border-0 last:pb-0">
                    <p className="text-sm font-medium leading-tight">{x.role}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {x.eventName} · {x.company}
                      {x.eventDate ? ` · ${x.eventDate}` : ""}
                    </p>
                    {x.ratingGiven != null && (
                      <p className="text-xs mt-1.5 flex items-center gap-1.5">
                        <StarRating rating={x.ratingGiven} />
                        {x.ratingComment && <span className="italic text-muted-foreground">"{x.ratingComment}"</span>}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function VolunteerDashboard() {
  return (
    <PageFade className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Volunteer dashboard</h1>
        <p className="text-muted-foreground text-sm mt-1">Apply to gigs, check in on the day, and build a verified work history.</p>
      </div>
      <Tabs defaultValue="gigs">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="gigs">Open gigs</TabsTrigger>
          <TabsTrigger value="applications">My applications</TabsTrigger>
          <TabsTrigger value="hires">My hires</TabsTrigger>
          <TabsTrigger value="direct">Direct offers</TabsTrigger>
          <TabsTrigger value="profile">My profile</TabsTrigger>
        </TabsList>
        <TabsContent value="gigs" className="mt-4">
          <OpenGigs />
        </TabsContent>
        <TabsContent value="applications" className="mt-4">
          <MyApplications />
        </TabsContent>
        <TabsContent value="hires" className="mt-4">
          <MyHires />
        </TabsContent>
        <TabsContent value="direct" className="mt-4">
          <VolunteerDirectOffers />
        </TabsContent>
        <TabsContent value="profile" className="mt-4">
          <MyProfile />
        </TabsContent>
      </Tabs>
    </PageFade>
  );
}
