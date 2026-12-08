// Vercel function: Juniper's conversation. All logic is in src/server/ai.ts.
import { handleAi } from '../src/server/ai';
export function POST(req: Request) { return handleAi(req, process.env); }
