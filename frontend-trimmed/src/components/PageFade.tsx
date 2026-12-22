import type { ReactNode } from "react";
import { motion } from "framer-motion";

/**
 * Wraps a page's content so navigating into it (switching dashboards,
 * tabs, roles) reads as a deliberate transition rather than a hard cut.
 * Applied once per page at the outermost content node -- individual
 * cards/lists inside can still have their own stagger via lib/motion.
 */
export function PageFade({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
