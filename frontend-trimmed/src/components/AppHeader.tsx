import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth-context";
import { NotificationBell } from "@/components/NotificationBell";

const ROLE_LABEL: Record<string, string> = {
  client: "Client",
  company: "Event company",
  volunteer: "Volunteer / staff",
};

export function AppHeader() {
  const { user, logout } = useAuth();
  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80"
    >
      <div className="mx-auto max-w-6xl flex items-center justify-between px-4 sm:px-6 py-4">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-xl font-semibold tracking-tight">EventHire</span>
        </div>
        {user && (
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground hidden sm:inline">
              {ROLE_LABEL[user.role]} · {user.name}
            </span>
            <Badge variant="secondary" className="sm:hidden">
              {ROLE_LABEL[user.role]}
            </Badge>
            <NotificationBell />
            <Button variant="ghost" size="sm" onClick={logout}>
              Log out
            </Button>
          </div>
        )}
      </div>
    </motion.header>
  );
}
