import { motion } from "framer-motion";
import { fadeInUp } from "@/lib/motion";

export function Privacy() {
  return (
    <div className="min-h-screen bg-background px-6 py-12">
      <motion.div className="mx-auto max-w-2xl space-y-6" initial="hidden" animate="show" variants={fadeInUp}>
        <div>
          <a href="#" className="text-sm text-muted-foreground hover:text-foreground">
            ← Back to EventHire
          </a>
          <h1 className="font-display text-3xl font-semibold mt-4">Privacy policy</h1>
          <p className="mt-1 text-sm text-muted-foreground">Last updated December 2026.</p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed">
          <p>
            EventHire ("we", "us") connects clients, event companies and volunteers/staff. This page explains what
            information we collect through the app and how we use it.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">What we collect</h2>
          <p>
            When you create an account -- with a password or by continuing with Google -- we store your name, email
            address, and the role you sign up as (client, company or volunteer). Depending on your role, we also
            store the profile details you choose to add, such as a company bio, services offered, city, or skills.
            If you sign in with Google, we store the Google account identifier used to recognise you on future
            sign-ins; we do not receive or store your Google password.
          </p>
          <p>
            We also store the activity you generate on the marketplace itself: event requests, bids, hires,
            messages between users, reviews, and notifications -- the data needed to run the marketplace.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">How we use it</h2>
          <p>
            We use this information to operate the marketplace: matching requests with companies, letting
            companies hire volunteers, showing verified work history and ratings, and sending you notifications
            about your own activity. We do not sell your personal information to third parties.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">Your choices</h2>
          <p>
            You can update your profile information from your dashboard at any time. To request deletion of your
            account and associated data, contact us at the email below.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">Contact</h2>
          <p>Questions about this policy can be sent to aatifullakhan2210@gmail.com.</p>
        </section>
      </motion.div>
    </div>
  );
}
