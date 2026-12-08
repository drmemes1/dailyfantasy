// The content schema tool. The schema itself is src/content/schema.ts.
//   node tools/content_schema.mts write            regenerate content/schema.json from it
//   node tools/content_schema.mts check BUNDLE     check a compiled bundle with the Zod schema; exits 1 on any problem
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';

// src/ imports end in .js (the Vercel functions need that); run straight from source, a .js import means the .ts file.
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) { if (s.startsWith('.') && s.endsWith('.js')) return next(s.slice(0, -3) + '.ts', c); throw e; } }`));
const { checkBundle, schemaJson } = await import('../src/content/schema.ts');

const root = path.join(import.meta.dirname, '..');
const [cmd, file] = process.argv.slice(2);
if (cmd === 'write') {
  fs.writeFileSync(path.join(root, 'content', 'schema.json'), JSON.stringify(schemaJson(), null, 2) + '\n');
  console.log('content/schema.json written');
} else if (cmd === 'check' && file) {
  const r = checkBundle(JSON.parse(fs.readFileSync(file, 'utf8')));
  if (!r.ok || r.dropped.length) {
    console.log(`Content schema check failed: ${r.dropped.length} item(s)`);
    for (const d of r.dropped) console.log(`  - ${d.id}: ${d.problems.join('; ')}`);
    process.exit(1);
  }
  console.log(`Content schema check passed: ${r.items.length} items`);
} else {
  console.log('usage: node tools/content_schema.mts write | check BUNDLE');
  process.exit(2);
}
