import { useState } from "react";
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
import type { Role } from "@/lib/types";

function Shell() {
  const { user, loading } = useAuth();
  const [authRole, setAuthRole] = useState<Role | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");
  const [isAdminRoute] = useState(() => window.location.hash === "#admin");

  if (isAdminRoute) {
    return <AdminReview />;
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
    <AuthProvider>
      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}
      <Shell />
      <Toaster position="top-center" />
    </AuthProvider>
  );
}
