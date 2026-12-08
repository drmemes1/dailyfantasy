// POST /api/tesla/car: the linked Tesla's gear, speed and route, read live and never stored.
import { handleCar } from '../../src/server/tesla.js';
export function POST(req: Request) { return handleCar(req, process.env); }
