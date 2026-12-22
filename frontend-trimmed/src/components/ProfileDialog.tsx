import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { StarRating } from "@/components/StarRating";
import { BadgeCheck } from "lucide-react";
import { api } from "@/lib/api";
import type { CompanyProfile, VolunteerProfile } from "@/lib/types";

export function ProfileDialog({
  kind,
  id,
  trigger,
}: {
  kind: "company" | "volunteer";
  id: string;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [volunteer, setVolunteer] = useState<VolunteerProfile | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      if (kind === "company") setCompany(await api.companyProfile(id));
      else setVolunteer(await api.volunteerProfile(id));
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
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader className={kind === "volunteer" ? "sr-only" : undefined}>
          <DialogTitle>{kind === "volunteer" && volunteer ? `${volunteer.name}'s profile` : "Profile"}</DialogTitle>
        </DialogHeader>
        {loading && <p className="text-sm text-muted-foreground">Loading...</p>}
        {!loading && kind === "company" && company && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-lg font-semibold">{company.companyName}</h3>
              {company.verified && (
                <Badge variant="outline" className="gap-1">
                  <BadgeCheck className="h-3 w-3" /> Verified
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {company.city} · Member since {new Date(company.memberSince).toLocaleDateString()}
            </p>
            <StarRating rating={company.rating} count={company.ratingCount} />
            <p className="text-sm">{company.bio}</p>
            {company.services.length > 0 && (
              <p className="text-xs text-muted-foreground">Services: {company.services.join(", ")}</p>
            )}
          </div>
        )}
        {!loading && kind === "volunteer" && volunteer && (
          <div className="-m-6 mb-0">
            <div className="h-16 rounded-t-lg bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--gold))]" />
            <div className="px-6 pb-6">
              <div className="flex items-end justify-between -mt-8">
                {volunteer.profilePhoto ? (
                  <img
                    src={volunteer.profilePhoto}
                    alt=""
                    className="h-20 w-20 rounded-full object-cover ring-4 ring-background"
                  />
                ) : (
                  <div className="h-20 w-20 rounded-full ring-4 ring-background bg-muted flex items-center justify-center font-display text-xl font-semibold text-muted-foreground">
                    {volunteer.name.charAt(0)}
                  </div>
                )}
                <div className="pb-1">
                  <StarRating rating={volunteer.rating} count={volunteer.ratingCount} />
                </div>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <h3 className="font-display text-xl font-semibold">{volunteer.name}</h3>
                {volunteer.idVerified && (
                  <Badge variant="outline" className="gap-1">
                    <BadgeCheck className="h-3 w-3" /> ID verified
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Volunteer / Staff · {volunteer.city} · Member since{" "}
                {new Date(volunteer.memberSince).toLocaleDateString()}
              </p>

              {volunteer.bio && <p className="text-sm mt-4 leading-relaxed">{volunteer.bio}</p>}

              {(volunteer.skills.length > 0 || volunteer.languages.length > 0 || volunteer.certifications.length > 0) && (
                <div className="mt-4 space-y-2">
                  {volunteer.skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {volunteer.skills.map((s) => (
                        <Badge key={s} variant="secondary" className="font-normal">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {volunteer.languages.length > 0 && (
                    <p className="text-xs text-muted-foreground">Speaks {volunteer.languages.join(", ")}</p>
                  )}
                  {volunteer.certifications.length > 0 && (
                    <p className="text-xs text-muted-foreground">Certified: {volunteer.certifications.join(", ")}</p>
                  )}
                </div>
              )}

              <div className="mt-5">
                <p className="text-sm font-medium mb-2">Experience ({volunteer.experience.length})</p>
                {volunteer.experience.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No completed jobs yet.</p>
                ) : (
                  <ol className="relative border-l border-border ml-1.5 space-y-4">
                    {volunteer.experience.map((x) => (
                      <li key={x.hireId} className="pl-4 relative">
                        <span className="absolute -left-[5px] top-1 h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-background" />
                        <p className="text-sm font-medium leading-tight">{x.role}</p>
                        <p className="text-xs text-muted-foreground">
                          {x.eventName} · {x.company}
                          {x.eventDate ? ` · ${x.eventDate}` : ""}
                        </p>
                        {x.ratingGiven != null && (
                          <p className="text-xs mt-1 flex items-center gap-1.5">
                            <StarRating rating={x.ratingGiven} />
                            {x.ratingComment && <span className="italic text-muted-foreground">"{x.ratingComment}"</span>}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
