// Vercel function: speaks one new sentence of Juniper's. All logic is in src/server/tts.ts.
import { handleTts } from '../src/server/tts';
export function POST(req: Request) { return handleTts(req, process.env); }
