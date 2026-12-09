// POST /api/tesla/login: Tesla's sign-in page for a parent (docs/TESLA.md). All logic is in src/server/tesla.ts.
import { handleLogin } from '../../src/server/tesla.js';
export function POST(req: Request) { return handleLogin(req, process.env); }
