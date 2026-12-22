import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/auth-context";
import type { Role } from "@/lib/types";
import { ApiError } from "@/lib/api";
import { PhotoCapture } from "@/components/PhotoCapture";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { fadeInUp } from "@/lib/motion";

const ROLE_COPY: Record<Role, { title: string; blurb: string; panel: string }> = {
  client: {
    title: "Client",
    blurb: "Post what you need and hire a verified event company.",
    panel: "Tell us what the event needs. Proposals start coming in from event companies within hours.",
  },
  company: {
    title: "Event company",
    blurb: "Win client work and hire verified volunteers or staff.",
    panel: "Bid on open requests, plan the day, and bring on staff whose work history you can actually see.",
  },
  volunteer: {
    title: "Volunteer / staff",
    blurb: "Apply to gigs, check in on the day, build a verified work history.",
    panel: "Every job you complete — checked in, rated, on record — makes the next company more likely to hire you.",
  },
};

export function AuthPage({
  initialRole,
  initialMode = "signup",
  onBack,
}: {
  initialRole: Role;
  initialMode?: "login" | "signup";
  onBack: () => void;
}) {
  const { login, signup, loginWithGoogle } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [role, setRole] = useState<Role>(initialRole);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Set only when a brand-new Google sign-in needs a role before the
  // account can be created -- see loginWithGoogle's needsRole response.
  const [googlePendingCredential, setGooglePendingCredential] = useState<string | null>(null);
  const [googlePendingName, setGooglePendingName] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [services, setServices] = useState("");
  const [bio, setBio] = useState("");
  const [skills, setSkills] = useState("");
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);

  async function handleGoogleCredential(credential: string, chosenRole?: Role) {
    setError(null);
    setLoading(true);
    try {
      const res = await loginWithGoogle(credential, chosenRole);
      if ("needsRole" in res) {
        // First time we've seen this Google account -- stash the
        // credential and ask which of the three roles they are, then
        // resubmit with the same credential once they pick.
        setGooglePendingCredential(credential);
        setGooglePendingName(res.name);
      }
    } catch {
      setError("Couldn't sign in with Google. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        const payload: Record<string, unknown> = { role, name, email, phone, password, city };
        if (role === "company") {
          payload.companyName = companyName || name;
          payload.services = services;
          payload.bio = bio;
        } else if (role === "volunteer") {
          payload.bio = bio;
          payload.skills = skills;
          payload.profilePhoto = profilePhoto;
        }
        await signup(payload);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(
          err.message === "email_taken"
            ? "That email is already registered — try logging in instead."
            : err.message === "invalid_credentials"
              ? "Incorrect email or password."
              : "Something went wrong. Please check the form and try again."
        );
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between border-r border-border bg-card bg-paper px-12 py-10">
        <button onClick={onBack} className="font-display text-xl font-semibold tracking-tight text-left">
          EventHire
        </button>
        <div className="max-w-sm">
          <p className="font-display text-3xl leading-[1.2] font-medium">{ROLE_COPY[role].panel}</p>
        </div>
        <p className="text-sm text-muted-foreground">Trusted by clients, companies and staff across Bengaluru.</p>
      </div>

      <div className="flex items-center justify-center px-4 sm:px-6 py-10">
        <div className="w-full max-w-md">
          <button onClick={onBack} className="lg:hidden font-display text-xl font-semibold tracking-tight mb-8 block">
            EventHire
          </button>

          <AnimatePresence mode="wait">
            {googlePendingCredential ? (
              <motion.div
                key="google-role-pick"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <h1 className="font-display text-2xl font-semibold">One more thing, {googlePendingName}</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Which of these are you? You can fill in the rest of your profile afterwards.
                </p>
                <motion.div
                  className="mt-6 space-y-3"
                  initial="hidden"
                  animate="show"
                  variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06 } } }}
                >
                  {(Object.keys(ROLE_COPY) as Role[]).map((r) => (
                    <motion.button
                      key={r}
                      type="button"
                      disabled={loading}
                      onClick={() => handleGoogleCredential(googlePendingCredential, r)}
                      variants={fadeInUp}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.98 }}
                      className="w-full rounded-md border border-border px-4 py-3 text-left transition-colors hover:border-primary hover:bg-accent disabled:opacity-60"
                    >
                      <span className="font-medium">{ROLE_COPY[r].title}</span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">{ROLE_COPY[r].blurb}</span>
                    </motion.button>
                  ))}
                </motion.div>
                {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
                <button
                  type="button"
                  onClick={() => setGooglePendingCredential(null)}
                  className="mt-6 text-sm text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="auth-form"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <AnimatePresence mode="wait">
                  <motion.h1
                    key={mode}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    className="font-display text-2xl font-semibold"
                  >
                    {mode === "login" ? "Welcome back" : "Create your account"}
                  </motion.h1>
                </AnimatePresence>
                <p className="mt-1 text-sm text-muted-foreground">{ROLE_COPY[role].blurb}</p>

                <div className="mt-6">
                  <GoogleSignInButton
                    text={mode === "login" ? "signin_with" : "signup_with"}
                    onCredential={(credential) => handleGoogleCredential(credential)}
                  />
                </div>
                <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  or continue with email
                  <span className="h-px flex-1 bg-border" />
                </div>

                <Tabs value={mode} onValueChange={(v) => setMode(v as "login" | "signup")} className="mb-5">
                  <TabsList className="grid grid-cols-2 w-full">
                    <TabsTrigger value="signup">Sign up</TabsTrigger>
                    <TabsTrigger value="login">Log in</TabsTrigger>
                  </TabsList>
                </Tabs>

                {mode === "signup" && (
                  <div className="mb-5">
                    <Label className="mb-2 block">I am a...</Label>
                    <div className="relative flex gap-1 border-b border-border">
                      {(Object.keys(ROLE_COPY) as Role[]).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRole(r)}
                          className={`relative px-3 py-2 text-sm font-medium transition-colors ${
                            role === r ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {ROLE_COPY[r].title}
                          {role === r && (
                            <motion.span
                              layoutId="role-tab-underline"
                              className="absolute inset-x-0 -bottom-px h-0.5 bg-primary"
                              transition={{ type: "spring", stiffness: 420, damping: 32 }}
                            />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <Label htmlFor="name">Full name</Label>
                <Input id="name" className="mt-1.5" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
            )}
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" className="mt-1.5" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            {mode === "signup" && (
              <div>
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" className="mt-1.5" value={phone} onChange={(e) => setPhone(e.target.value)} required />
              </div>
            )}
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                className="mt-1.5"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>

            {mode === "signup" && (
              <div>
                <Label htmlFor="city">City</Label>
                <Input id="city" className="mt-1.5" value={city} onChange={(e) => setCity(e.target.value)} required />
              </div>
            )}

            {mode === "signup" && role === "company" && (
              <>
                <div>
                  <Label htmlFor="companyName">Company name</Label>
                  <Input id="companyName" className="mt-1.5" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="services">Services (comma separated)</Label>
                  <Input
                    id="services"
                    className="mt-1.5"
                    placeholder="Weddings, corporate offsites"
                    value={services}
                    onChange={(e) => setServices(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="bio">Short bio</Label>
                  <Textarea id="bio" className="mt-1.5" value={bio} onChange={(e) => setBio(e.target.value)} rows={2} />
                </div>
              </>
            )}

            {mode === "signup" && role === "volunteer" && (
              <>
                <div>
                  <Label htmlFor="skills">Skills (comma separated)</Label>
                  <Input
                    id="skills"
                    className="mt-1.5"
                    placeholder="Registration, ushering, AV support"
                    value={skills}
                    onChange={(e) => setSkills(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="bio">Short bio</Label>
                  <Textarea id="bio" className="mt-1.5" value={bio} onChange={(e) => setBio(e.target.value)} rows={2} />
                </div>
                <div>
                  <Label className="mb-2 block">Profile photo (optional)</Label>
                  <PhotoCapture onCapture={setProfilePhoto} label="Add profile photo" />
                </div>
              </>
            )}

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              {loading ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
