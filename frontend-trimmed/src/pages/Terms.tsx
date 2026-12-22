import { motion } from "framer-motion";
import { fadeInUp } from "@/lib/motion";

export function Terms() {
  return (
    <div className="min-h-screen bg-background px-6 py-12">
      <motion.div className="mx-auto max-w-2xl space-y-6" initial="hidden" animate="show" variants={fadeInUp}>
        <div>
          <a href="#" className="text-sm text-muted-foreground hover:text-foreground">
            ← Back to EventHire
          </a>
          <h1 className="font-display text-3xl font-semibold mt-4">Terms of service</h1>
          <p className="mt-1 text-sm text-muted-foreground">Last updated December 2026.</p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed">
          <p>
            EventHire is a marketplace that connects clients planning events with event companies, and lets those
            companies hire volunteers and staff. By creating an account, you agree to these terms.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">What EventHire is -- and isn't</h2>
          <p>
            EventHire facilitates introductions, bidding, hiring and reviews between clients, companies and
            volunteers. We are not a party to the agreements that clients, companies and volunteers make with each
            other, and we don't guarantee the quality, safety or outcome of any event, booking or job.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">Your account</h2>
          <p>
            You're responsible for the accuracy of the information in your profile and for keeping your account
            secure. You can sign in with an email and password, or by continuing with Google; either way, one
            account should represent one person or company.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">Acceptable use</h2>
          <p>
            Don't use EventHire to post false information, harass other users, or attempt to circumvent the
            platform's review or verification features. We may suspend accounts that misuse the marketplace.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">Changes</h2>
          <p>
            EventHire is an early-stage product and these terms may be updated as the platform grows. Material
            changes will be reflected on this page.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">Contact</h2>
          <p>Questions about these terms can be sent to aatifullakhan2210@gmail.com.</p>
        </section>
      </motion.div>
    </div>
  );
}
