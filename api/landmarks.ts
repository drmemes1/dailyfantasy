// Vercel function: draws one landmark's art draft for review. All logic is in src/server/landmarks.ts.
import { handleLandmarks } from '../src/server/landmarks.js';
export function POST(req: Request) { return handleLandmarks(req, process.env); }
