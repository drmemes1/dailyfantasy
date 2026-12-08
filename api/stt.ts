// Vercel function: speech-to-text for one listening window. All logic is in src/server/stt.ts.
import { handleStt } from '../src/server/stt.js';
export function POST(req: Request) { return handleStt(req, process.env); }
