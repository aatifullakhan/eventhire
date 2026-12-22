import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import type { AgentRun, AgentTask } from "@/lib/types";
import { Sparkles } from "lucide-react";

// Pulls the latest output of each named agent step out of the run/task
// history already recorded for this request, and renders it as a
// structured "what the AI has produced so far" summary -- the event plan,
// vendor comparison, staffing plan, and budget breakdown the spec's AI
// Command Center section asks for, built entirely from real agent_tasks
// rows (never invented in the frontend).
function latestTaskFor(runs: AgentRun[], actionSuffix: string): AgentTask | null {
  const matches = runs
    .flatMap((r) => r.tasks)
    .filter((t) => t.toolName.endsWith(`.${actionSuffix}`))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return matches[0] ?? null;
}

function SourceBadge({ task }: { task: AgentTask | null }) {
  if (!task) return null;
  const meta = task.output?._agentMeta as { usedLlm?: boolean } | undefined;
  return (
    <Badge variant={meta?.usedLlm ? "sage" : "outline"} className="gap-1 text-[10px] px-1.5 py-0">
      {meta?.usedLlm ? (
        <>
          <Sparkles className="h-2.5 w-2.5" /> AI-generated
        </>
      ) : (
        "Rule-based draft"
      )}
    </Badge>
  );
}

export function EventPlanSummary({ requestId }: { requestId: string }) {
  const [runs, setRuns] = useState<AgentRun[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .agentRuns(requestId)
      .then((data) => {
        if (!cancelled) setRuns(data);
      })
      .catch(() => {
        if (!cancelled) setRuns([]);
      });
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  if (runs === null) {
    return <p className="text-sm text-muted-foreground">Loading plan…</p>;
  }
  if (runs.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing to show yet — start agentic planning to see the event plan, vendor comparison, staffing plan, and
        budget here.
      </p>
    );
  }

  const planTask = latestTaskFor(runs, "draft_event_plan");
  const vendorTask = latestTaskFor(runs, "source_vendor_candidates");
  const staffingTask = latestTaskFor(runs, "draft_staffing_plan");
  const budgetTask = latestTaskFor(runs, "draft_budget_breakdown");

  const plan = planTask?.output as
    | { event_type?: string; suggested_roles?: string[]; budget_range?: [number, number] }
    | undefined;
  const budget = budgetTask?.output as { total?: number; breakdown?: Record<string, number> } | undefined;

  return (
    <div className="space-y-4 text-sm">
      {plan && (
        <section className="border border-border rounded-[8px] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="font-medium">Event plan</h4>
            <SourceBadge task={planTask} />
          </div>
          <p className="text-muted-foreground">
            Event type: <span className="capitalize text-foreground">{plan.event_type}</span>
          </p>
          {plan.suggested_roles && plan.suggested_roles.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {plan.suggested_roles.map((role) => (
                <Badge key={role} variant="outline" className="text-xs">
                  {role}
                </Badge>
              ))}
            </div>
          )}
          {plan.budget_range && (
            <p className="text-muted-foreground text-xs">
              Estimated budget (rough range, not a quote): ₹{plan.budget_range[0].toLocaleString("en-IN")} – ₹
              {plan.budget_range[1].toLocaleString("en-IN")}
            </p>
          )}
        </section>
      )}

      {vendorTask && (
        <section className="border border-border rounded-[8px] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="font-medium">Vendor candidates</h4>
            <SourceBadge task={vendorTask} />
          </div>
          <p className="text-muted-foreground">
            {(vendorTask.output?.candidate_count as number | undefined) ?? 0} real marketplace vendor(s) found and
            matched to this event's categories.
          </p>
          {typeof vendorTask.output?.comparison_summary === "string" && (
            <p className="text-xs">{vendorTask.output.comparison_summary}</p>
          )}
        </section>
      )}

      {staffingTask && (
        <section className="border border-border rounded-[8px] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="font-medium">Staffing plan (draft)</h4>
            <SourceBadge task={staffingTask} />
          </div>
          {Array.isArray(staffingTask.output?.staffing_plan) ? (
            <ul className="text-muted-foreground text-xs space-y-0.5">
              {(staffingTask.output!.staffing_plan as { role: string; count_needed: number }[]).map((r) => (
                <li key={r.role}>
                  {r.role}: {r.count_needed} needed
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">No staffing shortfalls or counts proposed yet.</p>
          )}
        </section>
      )}

      {budget && (
        <section className="border border-border rounded-[8px] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="font-medium">Budget overview</h4>
            <SourceBadge task={budgetTask} />
          </div>
          <p className="text-muted-foreground">
            Proposed total:{" "}
            <span className="text-foreground font-medium">₹{(budget.total ?? 0).toLocaleString("en-IN")}</span>
            {budgetTask?.output?.requires_approval && (
              <Badge variant="gold" className="ml-2 text-[10px]">
                Needs your approval
              </Badge>
            )}
          </p>
          {budget.breakdown && (
            <ul className="text-xs text-muted-foreground space-y-0.5">
              {Object.entries(budget.breakdown).map(([label, amount]) => (
                <li key={label} className="flex justify-between">
                  <span className="capitalize">{label.replace(/^vendor:/, "Vendor — ").replace(/_/g, " ")}</span>
                  <span>₹{Math.round(amount).toLocaleString("en-IN")}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[10px] text-muted-foreground italic">
            All totals are computed deterministically from marketplace data — never by the AI.
          </p>
        </section>
      )}
    </div>
  );
}
