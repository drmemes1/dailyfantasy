// Vercel function: the Studio records Juniper's lines with ElevenLabs. All logic is in src/server/record.ts.
import { handleRecord } from '../src/server/record.js';
export function POST(req: Request) { return handleRecord(req, process.env); }
