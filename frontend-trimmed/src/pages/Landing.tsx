import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { fadeInUp, staggerContainer } from "@/lib/motion";
import type { Role } from "@/lib/types";

const ROLE_PATHS: {
  role: Role;
  accent: string;
  title: string;
  description: string;
}[] = [
  {
    role: "client",
    accent: "border-l-wine",
    title: "I'm hiring for an event",
    description:
      "Post what you need once. Compare proposals from event companies side by side, and hire the one that fits.",
  },
  {
    role: "company",
    accent: "border-l-gilt",
    title: "I run an event management company",
    description:
      "Bid on client requests, plan the event, and bring on verified volunteers or part-time staff for each role.",
  },
  {
    role: "volunteer",
    accent: "border-l-sage",
    title: "I want to work events",
    description:
      "Apply to open gigs, check in with a selfie on the day, and build a work history that companies can see and trust.",
  },
];

const TRUST_POINTS = [
  {
    title: "Checked in, not just booked",
    description: "Every hire confirms they showed up with a selfie on the day — no more guessing who turned up.",
  },
  {
    title: "Rated after the job is done",
    description: "Companies and staff rate each other once the work is complete, so reputations are earned, not claimed.",
  },
  {
    title: "Verification that carries over",
    description: "A staff member's history follows them from one event to the next, visible to any company that's hiring.",
  },
];

export function Landing({ onPick, onLogin }: { onPick: (role: Role) => void; onLogin: () => void }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto max-w-6xl flex items-center justify-between px-4 sm:px-6 py-5">
          <span className="font-display text-xl font-semibold tracking-tight">EventHire</span>
          <Button variant="outline" size="sm" onClick={onLogin}>
            Log in
          </Button>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-24 grid gap-14 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10">
        <motion.div
          className="max-w-xl"
          initial="hidden"
          animate="show"
          variants={staggerContainer}
        >
          <motion.h1
            variants={fadeInUp}
            className="font-display text-[2.75rem] sm:text-6xl font-semibold leading-[1.05] tracking-tight text-foreground"
          >
            Behind every good event is a team no one worried about.
          </motion.h1>
          <motion.p variants={fadeInUp} className="mt-6 text-lg text-muted-foreground leading-relaxed max-w-md">
            Post what you need and let event companies bid for it. Companies hire verified staff for
            the day. Everyone's work is checked in, completed, and rated — so the next person hiring
            doesn't have to guess.
          </motion.p>
          <motion.div variants={fadeInUp} className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" onClick={() => onPick("client")}>
              Post an event request
            </Button>
            <Button size="lg" variant="outline" onClick={() => onPick("volunteer")}>
              Find work at events
            </Button>
          </motion.div>
        </motion.div>

        <motion.div
          className="lg:pt-2"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="rounded-[10px] border border-border bg-card p-5 sm:p-6 transition-shadow hover:shadow-md">
            <p className="text-xs text-muted-foreground mb-4">An open request, right now</p>
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-xl font-semibold">Wedding · Bengaluru</h2>
              <span className="text-sm text-muted-foreground">Feb 14</span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">320 guests · ₹15L–₹20L budget</p>

            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between border-t border-border pt-3">
                <div>
                  <p className="text-sm font-medium">AANova Events</p>
                  <p className="text-xs text-muted-foreground">★ 4.5 · Verified</p>
                </div>
                <p className="text-sm font-medium">₹18,20,000</p>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-3">
                <div>
                  <p className="text-sm font-medium">StageCraft Events</p>
                  <p className="text-xs text-muted-foreground">Proposal just submitted</p>
                </div>
                <p className="text-sm font-medium">₹21,40,000</p>
              </div>
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground px-1">
            Once a client hires a company, that company brings on its own staff through the same marketplace.
          </p>
        </motion.div>
      </section>

      <section className="border-t border-border">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
          <h2 className="font-display text-2xl font-semibold mb-8">Where do you fit in?</h2>
          <motion.div
            className="grid sm:grid-cols-3 gap-5"
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.3 }}
            variants={staggerContainer}
          >
            {ROLE_PATHS.map((path) => (
              <motion.div
                key={path.role}
                variants={fadeInUp}
                whileHover={{ y: -4 }}
                transition={{ type: "spring", stiffness: 300, damping: 22 }}
                className={`rounded-[10px] border border-border ${path.accent} border-l-4 bg-card p-6 flex flex-col transition-shadow hover:shadow-md`}
              >
                <h3 className="font-display text-lg font-semibold">{path.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed flex-1">{path.description}</p>
                <Button variant="outline" className="mt-5 w-full" onClick={() => onPick(path.role)}>
                  Continue
                </Button>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      <section className="border-t border-border">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
          <h2 className="font-display text-2xl font-semibold mb-8">Trust built into every hire</h2>
          <motion.div
            className="grid sm:grid-cols-3 gap-10"
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.3 }}
            variants={staggerContainer}
          >
            {TRUST_POINTS.map((point) => (
              <motion.div key={point.title} variants={fadeInUp}>
                <h3 className="font-medium">{point.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{point.description}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 text-sm text-muted-foreground">
          EventHire
        </div>
      </footer>
    </div>
  );
}
