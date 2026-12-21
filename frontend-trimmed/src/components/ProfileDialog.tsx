import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
        <DialogHeader>
          <DialogTitle>Profile</DialogTitle>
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
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              {volunteer.profilePhoto && (
                <img src={volunteer.profilePhoto} alt="" className="h-12 w-12 rounded-full object-cover border" />
              )}
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-lg font-semibold">{volunteer.name}</h3>
                  {volunteer.idVerified && (
                    <Badge variant="outline" className="gap-1">
                      <BadgeCheck className="h-3 w-3" /> ID verified
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  {volunteer.city} · Member since {new Date(volunteer.memberSince).toLocaleDateString()}
                </p>
              </div>
            </div>
            <StarRating rating={volunteer.rating} count={volunteer.ratingCount} />
            <p className="text-sm">{volunteer.bio}</p>
            {volunteer.skills.length > 0 && (
              <p className="text-xs text-muted-foreground">Skills: {volunteer.skills.join(", ")}</p>
            )}
            <div>
              <p className="text-sm font-medium mb-1">Work history ({volunteer.experience.length})</p>
              <div className="space-y-2">
                {volunteer.experience.map((x) => (
                  <Card key={x.hireId}>
                    <CardContent className="pt-3 pb-3">
                      <p className="text-sm font-medium">
                        {x.role} · {x.eventName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {x.company} · {x.eventDate}
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
