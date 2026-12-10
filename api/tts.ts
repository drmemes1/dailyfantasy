// Vercel function: Juniper's cloud voice for Hey Groo. All logic is in src/server/tts.ts.
import { handleTts } from '../src/server/tts.js';
export function POST(req: Request) { return handleTts(req, process.env); }
