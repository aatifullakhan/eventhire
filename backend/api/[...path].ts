// Vercel serverless entry point: catch-all route so every request under
// /api/* is handled by this one function, which hands off to the shared
// Express app (the same app used by `npm run dev` locally).
import { app } from "../src/app";

export default app;
