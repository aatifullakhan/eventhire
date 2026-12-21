import { Request, Response, NextFunction } from "express";

// A lightweight shared-secret gate for the verification-review endpoints.
// There's no admin role in the user table (role is constrained to
// client/company/volunteer), so review access is a header key instead.
// Set ADMIN_KEY in the backend's Vercel project env vars for real use --
// this default only exists so the demo review screen works out of the box.
const ADMIN_KEY = process.env.ADMIN_KEY || "eventhire-admin";

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const key = req.header("x-admin-key");
  if (!key || key !== ADMIN_KEY) {
    return res.status(403).json({ error: "admin_key_required" });
  }
  next();
}
