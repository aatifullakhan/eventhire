import type { Variants } from "framer-motion";

// Shared animation vocabulary for the app -- a handful of deliberate,
// reusable motions rather than one-off tuning per page. Kept subtle:
// short durations, small distances, no bounce. Respects
// prefers-reduced-motion via MotionConfig in App.tsx.

export const fadeInUp: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
};

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.4, ease: "easeOut" } },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  show: { opacity: 1, scale: 1, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } },
};

// Wrap a list's container with this, give each child `variants={fadeInUp}`
// (no own `initial`/`animate` needed) and the children cascade in.
export const staggerContainer: Variants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.07, delayChildren: 0.05 },
  },
};

// A gentle page-level entrance, used once per page at the outermost
// content wrapper so navigating between views feels alive without
// re-animating every card every time.
export const pageTransition = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
};
