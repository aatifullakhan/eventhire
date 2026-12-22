import { useState } from "react";
import { MotionConfig } from "framer-motion";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { Toaster } from "@/components/ui/sonner";
import { AppHeader } from "@/components/AppHeader";
import { SplashScreen } from "@/components/SplashScreen";
import { Landing } from "@/pages/Landing";
import { AuthPage } from "@/pages/AuthPage";
import { ClientDashboard } from "@/pages/ClientDashboard";
import { CompanyDashboard } from "@/pages/CompanyDashboard";
import { VolunteerDashboard } from "@/pages/VolunteerDashboard";
import { AdminReview } from "@/pages/AdminReview";
import { Privacy } from "@/pages/Privacy";
import { Terms } from "@/pages/Terms";
import type { Role } from "@/lib/types";

function Shell() {
  const { user, loading } = useAuth();
  const [authRole, setAuthRole] = useState<Role | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");
  const [isAdminRoute] = useState(() => window.location.hash === "#admin");
  const [isPrivacyRoute] = useState(() => window.location.hash === "#privacy");
  const [isTermsRoute] = useState(() => window.location.hash === "#terms");

  if (isAdminRoute) {
    return <AdminReview />;
  }
  // Linked from the Google OAuth consent screen (Branding > Application
  // privacy policy / Terms of Service links) -- these need to resolve to
  // real pages for the app to be published out of Google's testing mode.
  if (isPrivacyRoute) {
    return <Privacy />;
  }
  if (isTermsRoute) {
    return <Terms />;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground text-sm">Loading...</div>
    );
  }

  if (!user) {
    if (authRole) {
      return <AuthPage initialRole={authRole} initialMode={authMode} onBack={() => setAuthRole(null)} />;
    }
    return (
      <Landing
        onPick={(role) => {
          setAuthMode("signup");
          setAuthRole(role);
        }}
        onLogin={() => {
          setAuthMode("login");
          setAuthRole("client");
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />
      {user.role === "client" && <ClientDashboard />}
      {user.role === "company" && <CompanyDashboard />}
      {user.role === "volunteer" && <VolunteerDashboard />}
    </div>
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}
        <Shell />
        <Toaster position="top-center" />
      </AuthProvider>
    </MotionConfig>
  );
}
