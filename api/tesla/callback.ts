// GET /api/tesla/callback: Tesla sends the parent back here (the redirect address registered with Tesla).
import { handleCallback } from '../../src/server/tesla.js';
export function GET(req: Request) { return handleCallback(req, process.env); }
