import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { adminApi, getAdminKey, setAdminKey } from "@/lib/api";
import type { CompanyProfile, VolunteerProfile } from "@/lib/types";
import { toast } from "sonner";
import { EmptyState } from "@/components/EmptyState";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ShieldCheck } from "lucide-react";
import { PageFade } from "@/components/PageFade";
import { fadeInUp, staggerContainer } from "@/lib/motion";

export function AdminReview() {
  const [keyInput, setKeyInput] = useState(getAdminKey() ?? "");
  const [authed, setAuthed] = useState(!!getAdminKey());
  const [volunteers, setVolunteers] = useState<VolunteerProfile[]>([]);
  const [companies, setCompanies] = useState<CompanyProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.verifications();
      setVolunteers(res.volunteers);
      setCompanies(res.companies);
      setAuthed(true);
    } catch {
      setError("Invalid admin key, or could not reach the server.");
      setAuthed(false);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (authed) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function connect() {
    setAdminKey(keyInput.trim());
    load();
  }

  async function reviewVolunteer(id: string, status: "verified" | "rejected") {
    try {
      await adminApi.verifyVolunteer(id, status);
      toast.success(`Volunteer ${status}.`);
      load();
    } catch {
      toast.error("Could not update that volunteer.");
    }
  }

  async function reviewCompany(id: string, status: "verified" | "rejected") {
    try {
      await adminApi.verifyCompany(id, status);
      toast.success(`Company ${status}.`);
      load();
    } catch {
      toast.error("Could not update that company.");
    }
  }

  if (!authed) {
    return (
      <div className="mx-auto max-w-sm px-4 py-16">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5" />
              <CardTitle>Admin review</CardTitle>
            </div>
            <CardDescription>Enter the admin key to review pending verifications.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              type="password"
              placeholder="Admin key"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && connect()}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button onClick={connect} className="w-full">
              Continue
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <PageFade className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Verification review</h1>
        <p className="text-muted-foreground text-sm mt-1">Approve or reject pending volunteer ID and company verifications.</p>
      </div>

      {loading ? (
        <ListSkeleton />
      ) : (
        <>
          <div>
            <h2 className="font-medium mb-2">Volunteers ({volunteers.length})</h2>
            {volunteers.length === 0 ? (
              <EmptyState title="Nothing pending" description="No volunteer ID submissions are waiting for review." />
            ) : (
              <motion.div className="space-y-3" initial="hidden" animate="show" variants={staggerContainer}>
                {volunteers.map((v) => (
                  <motion.div key={v.id} variants={fadeInUp} layout>
                    <Card>
                      <CardHeader>
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-base">{v.name}</CardTitle>
                          <Badge variant="secondary">pending</Badge>
                        </div>
                        <CardDescription>{v.city}</CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => reviewVolunteer(v.id, "verified")}>
                            Approve
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => reviewVolunteer(v.id, "rejected")}>
                            Reject
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </div>

          <div>
            <h2 className="font-medium mb-2">Companies ({companies.length})</h2>
            {companies.length === 0 ? (
              <EmptyState title="Nothing pending" description="No company verification submissions are waiting for review." />
            ) : (
              <motion.div className="space-y-3" initial="hidden" animate="show" variants={staggerContainer}>
                {companies.map((c) => (
                  <motion.div key={c.id} variants={fadeInUp} layout>
                    <Card>
                      <CardHeader>
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-base">{c.companyName}</CardTitle>
                          <Badge variant="secondary">pending</Badge>
                        </div>
                        <CardDescription>{c.city}</CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => reviewCompany(c.id, "verified")}>
                            Approve
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => reviewCompany(c.id, "rejected")}>
                            Reject
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </div>
        </>
      )}
    </PageFade>
  );
}
