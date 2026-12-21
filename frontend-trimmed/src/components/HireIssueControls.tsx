import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle } from "lucide-react";
import { api } from "@/lib/api";
import type { Hire } from "@/lib/types";
import { toast } from "sonner";

export function HireIssueControls({
  hire,
  canMarkNoShow,
  onChange,
}: {
  hire: Hire;
  canMarkNoShow?: boolean;
  onChange: () => void;
}) {
  const [showReason, setShowReason] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function markNoShow() {
    setBusy(true);
    try {
      await api.markNoShow(hire.id, reason || undefined);
      toast.success("Marked as a no-show.");
      setShowReason(false);
      setReason("");
      onChange();
    } catch {
      toast.error("Could not mark as a no-show.");
    } finally {
      setBusy(false);
    }
  }

  async function raiseDispute() {
    if (!reason.trim()) {
      toast.error("Add a short reason for the dispute.");
      return;
    }
    setBusy(true);
    try {
      await api.raiseDispute(hire.id, reason.trim());
      toast.success("Issue raised — the other side has been notified.");
      setShowReason(false);
      setReason("");
      onChange();
    } catch {
      toast.error("Could not raise the issue.");
    } finally {
      setBusy(false);
    }
  }

  async function resolve() {
    setBusy(true);
    try {
      await api.resolveDispute(hire.id);
      toast.success("Issue marked resolved.");
      onChange();
    } catch {
      toast.error("Could not resolve.");
    } finally {
      setBusy(false);
    }
  }

  const hasOpenDispute = !!hire.disputeReason && !hire.disputeResolvedAt;

  return (
    <div className="space-y-2">
      {hire.status === "no_show" && (
        <Badge variant="outline" className="gap-1 text-destructive border-destructive/40">
          <AlertTriangle className="h-3 w-3" /> No-show{hire.noShowReason ? `: ${hire.noShowReason}` : ""}
        </Badge>
      )}
      {hire.disputeReason && (
        <div className="text-xs rounded-[6px] border border-amber-300/60 bg-amber-50 text-amber-900 px-2 py-1.5">
          <span className="font-medium">{hasOpenDispute ? "Open issue: " : "Resolved issue: "}</span>
          {hire.disputeReason}
        </div>
      )}
      {!showReason ? (
        <div className="flex gap-2 flex-wrap">
          {canMarkNoShow && hire.status !== "completed" && hire.status !== "no_show" && (
            <Button size="sm" variant="outline" className="text-destructive" onClick={() => setShowReason(true)}>
              Mark no-show
            </Button>
          )}
          {!hasOpenDispute && (hire.status === "checked_in" || hire.status === "completed" || hire.status === "no_show") && (
            <Button size="sm" variant="ghost" onClick={() => setShowReason(true)}>
              Report an issue
            </Button>
          )}
          {hasOpenDispute && (
            <Button size="sm" variant="outline" onClick={resolve} disabled={busy}>
              Mark issue resolved
            </Button>
          )}
        </div>
      ) : (
        <div className="flex gap-2 flex-wrap">
          <Input placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-w-[160px] flex-1" />
          {canMarkNoShow && (
            <Button size="sm" variant="outline" onClick={markNoShow} disabled={busy}>
              Confirm no-show
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={raiseDispute} disabled={busy}>
            Raise issue
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setShowReason(false)}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
