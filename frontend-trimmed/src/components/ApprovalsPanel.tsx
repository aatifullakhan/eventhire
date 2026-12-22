import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { ApprovalRequest } from "@/lib/types";
import { toast } from "sonner";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { ListSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";

const ACTION_LABELS: Record<string, string> = {
  budget_commit: "Budget commitment",
  safety_review: "Safety & quality review",
};

function formatPayload(payload: Record<string, any>) {
  if (!payload || typeof payload !== "object") return null;
  const entries = Object.entries(payload).filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (entries.length === 0) return null;
  return (
    <div className="text-xs text-muted-foreground mt-1 space-y-0.5">
      {entries.map(([k, v]) => (
        <div key={k}>
          <span className="font-medium">{k.replace(/_/g, " ")}:</span>{" "}
          {Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v)}
        </div>
      ))}
    </div>
  );
}

// A list of pending (and recently decided) approvals the signed-in user can
// act on. Pass requestId to scope it to one event request (inside the AI
// Command Center dialog); omit it to show everything across the account
// (used on the Company dashboard's own Approvals tab).
export function ApprovalsPanel({ requestId, onDecided }: { requestId?: string; onDecided?: () => void }) {
  const [approvals, setApprovals] = useState<ApprovalRequest[] | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  async function load() {
    const data = await api.approvalsMine();
    setApprovals(requestId ? data.filter((a) => a.eventRequestId === requestId) : data);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);

  async function decide(id: string, approved: boolean) {
    setDecidingId(id);
    try {
      await api.decideApproval(id, approved);
      toast.success(approved ? "Approved — the agent will continue." : "Rejected — the agent run has been stopped.");
      await load();
      onDecided?.();
    } catch {
      toast.error("Could not record that decision. Please try again.");
    } finally {
      setDecidingId(null);
    }
  }

  if (approvals === null) return <ListSkeleton rows={2} />;

  if (approvals.length === 0) {
    return <EmptyState icon={ShieldCheck} title="Nothing waiting on you" description="Approval requests from the planning agents will show up here." />;
  }

  const pending = approvals.filter((a) => a.status === "pending");
  const decided = approvals.filter((a) => a.status !== "pending");

  return (
    <div className="space-y-3">
      {pending.map((a) => (
        <Card key={a.id} className="border-l-4 border-l-gilt">
          <CardContent className="pt-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <ShieldAlert className="h-4 w-4 text-gilt shrink-0" />
                  <span className="font-medium text-sm">{ACTION_LABELS[a.actionType] ?? a.actionType}</span>
                  {a.financialImpact != null && (
                    <Badge variant="gold">₹{a.financialImpact.toLocaleString("en-IN")}</Badge>
                  )}
                </div>
                <p className="text-sm mt-1">{a.summary}</p>
                {formatPayload(a.payload)}
              </div>
              <div className="flex flex-col gap-2 shrink-0">
                <Button size="sm" disabled={decidingId === a.id} onClick={() => decide(a.id, true)}>
                  Approve
                </Button>
                <Button size="sm" variant="outline" disabled={decidingId === a.id} onClick={() => decide(a.id, false)}>
                  Reject
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
      {decided.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none">Decided ({decided.length})</summary>
          <div className="mt-2 space-y-1">
            {decided.map((a) => (
              <div key={a.id} className="flex items-center justify-between border border-border rounded-[8px] p-2">
                <span>{ACTION_LABELS[a.actionType] ?? a.actionType}</span>
                <Badge variant={a.status === "approved" ? "sage" : "outline"}>{a.status}</Badge>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
