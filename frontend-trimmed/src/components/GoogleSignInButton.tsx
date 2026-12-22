import { useEffect, useRef } from "react";

// Minimal shape of the bits of Google Identity Services (GIS) this
// component actually calls -- the full library ships its own much larger
// type surface, which isn't worth pulling in for one button.
declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: { client_id: string; callback: (resp: { credential: string }) => void }) => void;
          renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}

const SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

let scriptLoadPromise: Promise<void> | null = null;
function loadGisScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${SCRIPT_SRC}"]`);
      if (existing) {
        existing.addEventListener("load", () => resolve());
        return;
      }
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("failed_to_load_google_script"));
      document.head.appendChild(script);
    });
  }
  return scriptLoadPromise;
}

/**
 * Renders Google's own "Sign in with Google" button (not a custom
 * look-alike -- Google's terms require using their rendered button for
 * this flow) and hands the signed ID-token credential it returns up to
 * onCredential, which calls POST /auth/google via loginWithGoogle.
 *
 * Renders nothing if VITE_GOOGLE_CLIENT_ID isn't set, so this is safe to
 * always include in the page even before Google OAuth is configured --
 * same "quietly inert until configured" pattern as the LLM providers.
 */
export function GoogleSignInButton({
  onCredential,
  text = "continue_with",
}: {
  onCredential: (credential: string) => void;
  text?: "signin_with" | "signup_with" | "continue_with";
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!CLIENT_ID || !containerRef.current) return;
    let cancelled = false;
    loadGisScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: CLIENT_ID,
          callback: (resp) => onCredential(resp.credential),
        });
        window.google.accounts.id.renderButton(containerRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text,
          width: 360,
        });
      })
      .catch(() => {
        /* Google's script failed to load (offline, blocked, etc.) -- the
           button simply doesn't appear; email/password still works. */
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  if (!CLIENT_ID) return null;
  return <div ref={containerRef} className="flex justify-center" />;
}
