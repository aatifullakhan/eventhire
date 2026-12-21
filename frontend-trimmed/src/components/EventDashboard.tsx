import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { EventDashboard as EventDashboardData, Milestone } from "@/lib/types";
import { toast } from "sonner";
import { ListSkeleton } from "@/components/ui/skeleton";

// Live-ish view of one event's staffing fill rate, check-ins, vendor status and
// milestone payments. Refreshed by polling (re-fetch on open / manual refresh) --
// there's no websocket/push channel wired up in this deployment.
export function EventDashboardDialog({ eventId, eventName }: { eventId: string; eventName: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<EventDashboardData | null>(null);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(false);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");

  async function load() {
    setLoading(true);
    try {
      const [dash, ms] = await Promise.all([api.eventDashboard(eventId), api.eventMilestones(eventId)]);
      setData(dash);
      setMilestones(ms);
    } finally {
      setLoading(false);
    }
  }

  async function createMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!label || !amount) return;
    try {
      await api.createMilestone(eventId, { label, amount: Number(amount), dueDate: dueDate || undefined });
      setLabel("");
      setAmount("");
      setDueDate("");
      toast.success("Milestone added.");
      load();
    } catch {
      toast.error("Could not add the milestone.");
    }
  }

  async function setStatus(id: string, status: "pending" | "held" | "released") {
    try {
      await api.setMilestoneStatus(id, status);
      load();
    } catch {
      toast.error("Could not update the milestone.");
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
          Live dashboard
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{eventName} — live dashboard</DialogTitle>
        </DialogHeader>
        {loading || !data ? (
          <ListSkeleton rows={3} />
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Stat label="Roles filled" value={`${data.summary.fillPercent}%`} sub={`${data.summary.totalHired}/${data.summary.totalNeeded}`} />
              <Stat label="Checked in" value={`${data.summary.checkinPercent}%`} sub={`${data.summary.totalCheckedIn}/${data.summary.totalHired}`} />
              <Stat label="No-shows" value={String(data.summary.noShows)} />
              <Stat label="Vendors engaged" value={String(data.vendorRequests.length)} />
            </div>

            <div>
              <h4 className="font-medium text-sm mb-2">Roles</h4>
              <div className="space-y-1">
                {data.roles.length === 0 && <p className="text-sm text-muted-foreground">No roles posted for this event yet.</p>}
                {data.roles.map((r) => (
                  <div key={r.id} className="flex items-center justify-between text-sm border border-border rounded-[8px] p-2">
                    <span>{r.title}</span>
                    <span className="text-muted-foreground">
                      {r.countHired}/{r.countNeeded} hired · {r.checkedIn} checked in
                      {r.noShow > 0 ? ` · ${r.noShow} no-show` : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-medium text-sm mb-2">Vendors</h4>
              {data.vendorRequests.length === 0 ? (
                <p className="text-sm text-muted-foreground">No vendor quote requests linked to this event yet.</p>
              ) : (
                <div className="space-y-1">
                  {data.vendorRequests.map((v) => (
                    <div key={v.id} className="flex items-center justify-between text-sm border border-border rounded-[8px] p-2">
                      <span>Vendor request</span>
                      <Badge variant={v.status === "booked" ? "gold" : "outline"}>{v.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="font-medium text-sm mb-2">Milestone payments</h4>
              <p className="text-xs text-muted-foreground mb-2">
                Status tracking only — no payment processor is connected, so marking a milestone "released" does not move
                any money. It's a shared checklist for you and the client.
              </p>
              <form onSubmit={createMilestone} className="grid sm:grid-cols-[1fr_120px_140px_auto] gap-2 mb-3">
                <Input placeholder="Label, e.g. Advance" value={label} onChange={(e) => setLabel(e.target.value)} />
                <Input type="number" placeholder="Amount ₹" value={amount} onChange={(e) => setAmount(e.target.value)} />
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                <Button type="submit" size="sm">
                  Add
                </Button>
              </form>
              <div className="space-y-1">
                {milestones.length === 0 && <p className="text-sm text-muted-foreground">No milestones yet.</p>}
                {milestones.map((m) => (
                  <div key={m.id} className="flex items-center justify-between text-sm border border-border rounded-[8px] p-2">
                    <div>
                      <span className="font-medium">{m.label}</span>{" "}
                      <span className="text-muted-foreground">₹{m.amount.toLocaleString("en-IN")}</span>
                      {m.dueDate && <span className="text-muted-foreground"> · due {m.dueDate}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={m.status === "released" ? "gold" : m.status === "held" ? "sage" : "outline"}>{m.status}</Badge>
                      {m.status !== "released" && (
                        <Button size="sm" variant="outline" onClick={() => setStatus(m.id, m.status === "pending" ? "held" : "released")}>
                          Mark {m.status === "pending" ? "held" : "released"}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card>
      <CardContent className="pt-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold">{value}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}
