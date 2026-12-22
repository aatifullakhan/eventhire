/**
 * Verifies a Google "Sign in with Google" ID token server-side.
 *
 * This is the simple, no-client-secret flow: the frontend's Google button
 * (Google Identity Services) hands back a signed JWT ("credential")
 * directly in the browser -- there's no authorization-code exchange, so
 * no GOOGLE_CLIENT_SECRET is needed anywhere in this app. What *does*
 * need checking server-side, because the frontend can't be trusted to
 * have checked it honestly, is that the token:
 *   - is a real token Google issued (valid signature),
 *   - was issued for *this* app (aud == our client id), not some other
 *     site's Google sign-in button,
 *   - hasn't expired,
 *   - and carries a verified email address.
 *
 * Google's own `tokeninfo` endpoint does all of that signature/expiry
 * checking for us and is the officially documented way to validate a
 * token server-side without pulling in a JWT/JWKS library:
 * https://developers.google.com/identity/sign-in/web/backend-auth
 */

export class GoogleAuthError extends Error {}

export interface GoogleIdentity {
  googleId: string; // Google's stable per-account "sub"
  email: string;
  name: string;
}

export async function verifyGoogleIdToken(idToken: string): Promise<GoogleIdentity> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new GoogleAuthError("google_sign_in_not_configured");
  }
  if (!idToken || typeof idToken !== "string") {
    throw new GoogleAuthError("missing_credential");
  }

  let resp: Response;
  try {
    resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
  } catch {
    throw new GoogleAuthError("google_unreachable");
  }
  if (!resp.ok) {
    throw new GoogleAuthError("invalid_credential");
  }
  const body = (await resp.json()) as Record<string, string>;

  if (body.aud !== clientId) {
    throw new GoogleAuthError("audience_mismatch");
  }
  if (body.iss !== "accounts.google.com" && body.iss !== "https://accounts.google.com") {
    throw new GoogleAuthError("issuer_mismatch");
  }
  if (body.email_verified !== "true") {
    throw new GoogleAuthError("email_not_verified");
  }
  if (!body.sub || !body.email) {
    throw new GoogleAuthError("invalid_credential");
  }

  return {
    googleId: body.sub,
    email: body.email,
    name: body.name || body.email.split("@")[0],
  };
}
