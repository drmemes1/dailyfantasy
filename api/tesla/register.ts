// POST /api/tesla/register: registers our domain with Tesla, once per region, by an admin with config.manage.
import { handleRegister } from '../../src/server/tesla.js';
export function POST(req: Request) { return handleRegister(req, process.env); }
