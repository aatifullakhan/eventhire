import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import type { AgentRun, AgentTask } from "@/lib/types";
import { Bot, CircleCheck, CircleX, Loader2 } from "lucide-react";

const AGENT_LABELS: Record<string, string> = {
  event_planner: "Event Planner",
  vendor_agent: "Vendor & Agency",
  staffing_agent: "Staffing",
  budget_agent: "Budget",
  operations_agent: "Operations",
  quality_safety_agent: "Quality & Safety",
  orchestrator: "Orchestrator",
};

function agentLabel(toolName: string) {
  const agent = toolName.split(".")[0];
  return AGENT_LABELS[agent] ?? agent;
}

function actionLabel(toolName: string) {
  const action = toolName.split(".").slice(1).join(".");
  if (!action) return toolName;
  return action.replace(/_/g, " ");
}

const RUN_ACTIVE: AgentRun["status"][] = ["queued", "running", "awaiting_approval"];

function runStatusBadge(status: AgentRun["status"]) {
  switch (status) {
    case "completed":
      return (
        <Badge variant="sage" className="gap-1">
          <CircleCheck className="h-3 w-3" /> Completed
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="destructive" className="gap-1">
          <CircleX className="h-3 w-3" /> Failed
        </Badge>
      );
    case "cancelled":
      return <Badge variant="outline">Cancelled</Badge>;
    case "awaiting_approval":
      return <Badge variant="gold">Awaiting approval</Badge>;
    default:
      return (
        <Badge variant="secondary" className="gap-1">
          <Loader2 className="h-3 w-3 animate-spin" /> Running
        </Badge>
      );
  }
}

// Polls a request's agent runs while any of them is still active, and
// renders every task across every run as one chronological timeline.
// Stops polling once nothing is left in flight.
export function AgentActivityFeed({ requestId, onChange }: { requestId: string; onChange?: () => void }) {
  const [runs, setRuns] = useState<AgentRun[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevActiveCount = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function tick() {
      try {
        const data = await api.agentRuns(requestId);
        if (cancelled) return;
        setRuns(data);
        const activeCount = data.filter((r) => RUN_ACTIVE.includes(r.status)).length;
        if (prevActiveCount.current !== null && activeCount !== prevActiveCount.current) {
          onChange?.();
        }
        prevActiveCount.current = activeCount;
        if (activeCount > 0) {
          timer.current = setTimeout(tick, 3000);
        }
      } catch {
        // transient fetch error -- try again shortly rather than giving up
        if (!cancelled) timer.current = setTimeout(tick, 5000);
      }
    }

    tick();
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);

  if (runs === null) {
    return <p className="text-sm text-muted-foreground">Loading agent activity…</p>;
  }

  if (runs.length === 0) {
    return <p className="text-sm text-muted-foreground">No agent runs yet for this request.</p>;
  }

  const items = runs
    .flatMap((r) => r.tasks.map((t) => ({ run: r, task: t })))
    .sort((a, b) => new Date(a.task.createdAt).getTime() - new Date(b.task.createdAt).getTime());

  return (
    <div className="space-y-4">
      {runs.map((r) => (
        <div key={r.id} className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Run started {new Date(r.createdAt).toLocaleString()}</span>
          {runStatusBadge(r.status)}
        </div>
      ))}
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No steps logged yet — the run should post its first update shortly.</p>
      ) : (
        <div className="space-y-2">
          {items.map(({ task }) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </div>
      )}
    </div>
  );
}

function TaskRow({ task }: { task: AgentTask }) {
  const meta = task.output?._agentMeta as { usedLlm?: boolean; note?: string | null } | undefined;
  return (
    <div className="flex items-start gap-2 border border-border rounded-[8px] p-2.5 text-sm">
      <Bot className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">{agentLabel(task.toolName)}</span>
          <span className="text-xs text-muted-foreground shrink-0">{new Date(task.createdAt).toLocaleTimeString()}</span>
        </div>
        <div className="flex items-center gap-2">
          <p className="text-muted-foreground capitalize">{actionLabel(task.toolName)}</p>
          {meta && (
            <Badge variant={meta.usedLlm ? "sage" : "outline"} className="text-[10px] px-1.5 py-0">
              {meta.usedLlm ? "AI-generated" : "Rule-based"}
            </Badge>
          )}
        </div>
        {task.output?.summary && typeof task.output.summary === "string" && (
          <p className="text-xs mt-1">{task.output.summary}</p>
        )}
        {task.output?.comparison_summary && typeof task.output.comparison_summary === "string" && (
          <p className="text-xs mt-1">{task.output.comparison_summary}</p>
        )}
        {meta?.note && <p className="text-xs mt-1 text-muted-foreground italic">{meta.note}</p>}
      </div>
    </div>
  );
}
