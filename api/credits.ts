// Vercel function: ElevenLabs credits left this month. All logic is in src/server/credits.ts.
import { handleCredits } from '../src/server/credits.js';
export function GET(req: Request) { return handleCredits(req, process.env); }
