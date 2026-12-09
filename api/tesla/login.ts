// /api/tesla/login: POST, Tesla's sign-in page for a parent; GET, the car's own one-tap link (docs/TESLA.md).
// All logic is in src/server/tesla.ts.
import { handleLogin } from '../../src/server/tesla.js';
export function POST(req: Request) { return handleLogin(req, process.env); }
export function GET(req: Request) { return handleLogin(req, process.env); }
