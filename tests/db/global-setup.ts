// Starts a throwaway Postgres for the database tests, applies the Supabase shim, every migration in order and the
// seed, and stops it afterwards. Nothing touches a real Supabase project.
//
// Needs the Postgres server binaries (initdb, pg_ctl). Set PG_BIN to their folder if they are not found.
// GitHub's ubuntu-24.04 runners have them in /usr/lib/postgresql/16/bin.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import pg from 'pg';
import type { TestProject } from 'vitest/node';

const ROOT = resolve(import.meta.dirname, '..', '..');

function pgBin(): string | null {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const base = '/usr/lib/postgresql';
  if (existsSync(base)) {
    const versions = readdirSync(base).filter(v => existsSync(join(base, v, 'bin', 'initdb'))).sort((a, b) => Number(b) - Number(a));
    if (versions.length) return join(base, versions[0], 'bin');
  }
  for (const dir of ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin']) if (existsSync(join(dir, 'initdb'))) return dir;
  return null;
}

// initdb refuses to run as root, so as root the server runs as the postgres user.
function run(bin: string, args: string[]) {
  const asRoot = typeof process.getuid === 'function' && process.getuid() === 0;
  if (asRoot) execFileSync('runuser', ['-u', 'postgres', '--', bin, ...args], { stdio: 'pipe' });
  else execFileSync(bin, args, { stdio: 'pipe' });
}

export default async function setup(project: TestProject) {
  const bin = pgBin();
  if (!bin) throw new Error('Postgres server binaries not found: install PostgreSQL 16+ or set PG_BIN (see docs/DATABASE.md)');
  const dir = mkdtempSync(join(tmpdir(), 'groo-db-'));
  chmodSync(dir, 0o777);
  if (process.getuid?.() === 0) execFileSync('chown', ['postgres', dir]);
  const data = join(dir, 'data');
  const port = 54000 + Math.floor(Math.random() * 900);
  run(join(bin, 'initdb'), ['-D', data, '-U', 'postgres', '--auth=trust', '--no-sync', '-E', 'UTF8', '--locale=C']);
  run(join(bin, 'pg_ctl'), ['-D', data, '-l', join(dir, 'log'), '-w', '-o', `-k ${dir} -p ${port} -c listen_addresses='' -c fsync=off`, 'start']);

  const conn = { host: dir, port, user: 'postgres', database: 'postgres' };
  const c = new pg.Client(conn);
  await c.connect();
  const files = [
    join(ROOT, 'tests', 'db', 'supabase-shim.sql'),
    ...readdirSync(join(ROOT, 'supabase', 'migrations')).filter(f => f.endsWith('.sql')).sort().map(f => join(ROOT, 'supabase', 'migrations', f)),
    join(ROOT, 'supabase', 'seed.sql'),
  ];
  for (const f of files) {
    try {
      await c.query(readFileSync(f, 'utf8'));
    } catch (e) {
      await c.end();
      run(join(bin, 'pg_ctl'), ['-D', data, '-m', 'immediate', 'stop']);
      throw new Error(`${f.replace(ROOT + '/', '')}: ${(e as Error).message}`);
    }
  }
  await c.end();
  project.provide('db', conn);

  return () => {
    try { run(join(bin, 'pg_ctl'), ['-D', data, '-m', 'fast', '-w', 'stop']); } catch { /* already stopped */ }
    rmSync(dir, { recursive: true, force: true });
  };
}

declare module 'vitest' {
  export interface ProvidedContext {
    db: { host: string; port: number; user: string; database: string };
  }
}
