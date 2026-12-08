// Vercel runs api/*.ts as Node ES modules without bundling, and Node needs the file ending on every relative import:
// '../src/server/ai' crashes every request (FUNCTION_INVOCATION_FAILED); '../src/server/ai.js' works. This walks every
// file the servers reach and checks each relative import names a .js file that exists as .ts.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { expect, test } from 'vitest';

test('every relative import reachable from api/ ends in .js and points at a real file', () => {
  const todo = ['api/ai.ts', 'api/stt.ts', 'api/report.ts'], seen = new Set<string>(), bad: string[] = [];
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    for (const m of readFileSync(f, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const spec = m[1], ts = normalize(join(dirname(f), spec)).replace(/\.js$/, '.ts');
      if (!spec.endsWith('.js') || !existsSync(ts)) bad.push(f + ': ' + spec); else todo.push(ts);
    }
  }
  expect(bad).toEqual([]);
  expect(seen.size).toBeGreaterThan(5);
});
