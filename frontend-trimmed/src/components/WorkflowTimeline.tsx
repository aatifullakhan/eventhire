import type { RequestWorkflow, WorkflowState } from "@/lib/types";

// The stages a request is expected to pass through, in order. Not every
// stage is reachable from every path (e.g. a purely staffing-led request
// may never hit QUOTE_REQUESTS) -- this is a reference line, not a promise
// that every dot will light up.
const STAGE_ORDER: WorkflowState[] = [
  "INQUIRY",
  "REQUIREMENTS_GATHERING",
  "PLANNING",
  "QUOTE_REQUESTS",
  "PROPOSAL_COMPARISON",
  "CLIENT_APPROVAL",
  "BOOKING",
  "STAFFING",
  "EVENT_PREPARATION",
  "EVENT_EXECUTION",
  "COMPLETION",
  "FEEDBACK_AND_REPORT",
];

const STAGE_LABELS: Record<WorkflowState, string> = {
  INQUIRY: "Inquiry",
  REQUIREMENTS_GATHERING: "Gathering requirements",
  PLANNING: "Planning",
  QUOTE_REQUESTS: "Requesting quotes",
  PROPOSAL_COMPARISON: "Comparing proposals",
  CLIENT_APPROVAL: "Awaiting your approval",
  BOOKING: "Booking",
  STAFFING: "Staffing",
  EVENT_PREPARATION: "Preparing for the event",
  EVENT_EXECUTION: "Event live",
  COMPLETION: "Complete",
  FEEDBACK_AND_REPORT: "Feedback & report",
  CANCELLED: "Cancelled",
};

export function WorkflowTimeline({ workflow }: { workflow: RequestWorkflow }) {
  if (!workflow.state) {
    return <p className="text-sm text-muted-foreground">No agentic planning has started on this request yet.</p>;
  }

  if (workflow.state === "CANCELLED") {
    return (
      <div className="text-sm border border-border rounded-[8px] p-3">
        <span className="font-medium text-destructive">Cancelled</span>
        <span className="text-muted-foreground"> — the planning run was stopped before completion.</span>
      </div>
    );
  }

  const currentIndex = STAGE_ORDER.indexOf(workflow.state);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-1 gap-y-2">
        {STAGE_ORDER.map((stage, i) => {
          const done = currentIndex >= 0 && i < currentIndex;
          const active = i === currentIndex;
          return (
            <div key={stage} className="flex items-center">
              <div
                className={`h-6 px-2 flex items-center rounded-[4px] text-xs font-medium whitespace-nowrap ${
                  active
                    ? "bg-sage text-white"
                    : done
                      ? "bg-sage/15 text-sage"
                      : "bg-secondary/60 text-muted-foreground"
                }`}
              >
                {STAGE_LABELS[stage]}
              </div>
              {i < STAGE_ORDER.length - 1 && <div className="w-3 h-px bg-border mx-0.5" />}
            </div>
          );
        })}
      </div>
      {workflow.history.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none">History ({workflow.history.length})</summary>
          <div className="mt-2 space-y-1">
            {workflow.history
              .slice()
              .reverse()
              .map((h) => (
                <div key={h.id}>
                  {h.fromState ? `${STAGE_LABELS[h.fromState]} → ` : ""}
                  {STAGE_LABELS[h.toState]}
                  {h.actor ? ` · ${h.actor}` : ""} · {new Date(h.createdAt).toLocaleString()}
                </div>
              ))}
          </div>
        </details>
      )}
    </div>
  );
}
