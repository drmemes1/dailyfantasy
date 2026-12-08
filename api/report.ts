// POST /api/report: report one of Juniper's AI answers for review (src/server/ai.ts).
import { handleReport } from '../src/server/ai.js';
export function POST(req: Request) { return handleReport(req, process.env); }
