import { useEffect, useState } from "react";

/**
 * The first thing anyone sees when the app loads: the EventHire wordmark,
 * full-screen, for a few seconds, before the real app underneath fades in.
 *
 * Deliberately not a spinner or a progress bar -- there's nothing being
 * loaded that the splash is covering for; it's a brand beat, so it reads
 * as a mark settling into place rather than a thing waiting to finish.
 */
export function SplashScreen({
  durationMs = 3000,
  onDone,
}: {
  durationMs?: number;
  onDone: () => void;
}) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const leaveTimer = setTimeout(() => setLeaving(true), durationMs - 400);
    const doneTimer = setTimeout(onDone, durationMs);
    return () => {
      clearTimeout(leaveTimer);
      clearTimeout(doneTimer);
    };
  }, [durationMs, onDone]);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-background transition-opacity duration-400 ease-out ${
        leaving ? "opacity-0" : "opacity-100"
      }`}
      style={{ transitionDuration: "400ms" }}
      aria-hidden="true"
    >
      <div className="flex flex-col items-center gap-3">
        <span
          className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-foreground opacity-0 animate-[splash-mark_0.7s_ease-out_0.1s_forwards]"
        >
          Event<span className="text-wine">Hire</span>
        </span>
        <span
          className="h-px w-10 bg-gilt opacity-0 animate-[splash-rule_0.5s_ease-out_0.5s_forwards]"
        />
      </div>
      <style>{`
        @keyframes splash-mark {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes splash-rule {
          from { opacity: 0; width: 0; }
          to { opacity: 1; width: 2.5rem; }
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-\\[splash-mark_0\\.7s_ease-out_0\\.1s_forwards\\],
          .animate-\\[splash-rule_0\\.5s_ease-out_0\\.5s_forwards\\] {
            animation: none !important;
            opacity: 1 !important;
          }
        }
      `}</style>
    </div>
  );
}
