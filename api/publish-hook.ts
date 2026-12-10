// Vercel function: rebuild production after the Studio publishes. All logic is in src/server/publish.ts.
import { handlePublishHook } from '../src/server/publish.js';
export function POST(req: Request) { return handlePublishHook(req, process.env); }
