import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import type { RequestWorkflow } from "@/lib/types";
import { toast } from "sonner";
import { BotMessageSquare } from "lucide-react";
import { WorkflowTimeline } from "@/components/WorkflowTimeline";
import { AgentActivityFeed } from "@/components/AgentActivityFeed";
import { ApprovalsPanel } from "@/components/ApprovalsPanel";
import { EventPlanSummary } from "@/components/EventPlanSummary";

// The client-facing control room for one event request: start (or watch) the
// agentic planning run, follow its progress stage by stage, and act on any
// approvals it raises -- all for the request this dialog was opened from.
export function AgentCommandCenterDialog({ requestId, requestLabel }: { requestId: string; requestLabel: string }) {
  const [open, setOpen] = useState(false);
  const [workflow, setWorkflow] = useState<RequestWorkflow | null>(null);
  const [starting, setStarting] = useState(false);

  async function loadWorkflow() {
    try {
      const w = await api.requestWorkflow(requestId);
      setWorkflow(w);
    } catch {
      // leave previous state if the fetch fails; AgentActivityFeed keeps polling regardless
    }
  }

  async function handleStart() {
    setStarting(true);
    try {
      await api.startAgentPlan(requestId);
      toast.success("Agent planning started — follow progress in the Activity tab.");
      await loadWorkflow();
    } catch {
      toast.error("Could not start agent planning. The agent service may be unavailable right now.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) loadWorkflow();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1">
          <BotMessageSquare className="h-4 w-4" /> AI Command Center
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{requestLabel} — AI Command Center</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {workflow && <WorkflowTimeline workflow={workflow} />}

          {(!workflow || !workflow.state) && (
            <Button onClick={handleStart} disabled={starting}>
              {starting ? "Starting…" : "Start agentic planning"}
            </Button>
          )}

          <Tabs defaultValue="activity">
            <TabsList>
              <TabsTrigger value="activity">Agent activity</TabsTrigger>
              <TabsTrigger value="plan">Plan &amp; budget</TabsTrigger>
              <TabsTrigger value="approvals">Approvals</TabsTrigger>
            </TabsList>
            <TabsContent value="activity" className="mt-3">
              <AgentActivityFeed requestId={requestId} onChange={loadWorkflow} />
            </TabsContent>
            <TabsContent value="plan" className="mt-3">
              <EventPlanSummary requestId={requestId} />
            </TabsContent>
            <TabsContent value="approvals" className="mt-3">
              <ApprovalsPanel requestId={requestId} onDecided={loadWorkflow} />
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
