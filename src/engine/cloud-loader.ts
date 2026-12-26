// F7: accounts and cloud sync load only when their flags are on (flags.json, or ?flags=cloudSync for testing), as a
// separate script, cloud.js, so the car screen's start-up is unchanged for everyone else. The game itself never
// calls it: cloud sync sits behind GrooEngine.saved as a storage provider (src/backend/cloud).
export const CLOUD_FLAGS = ['cloudSync', 'devicePairing'] as const;

/** The flags as the game reads them (content.js): flags.json, then ?flags=name,-other. */
export function flagsFrom(file: Record<string, unknown> | null, search: string): Record<string, boolean> {
  const flags: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(file ?? {})) flags[k] = !!v;
  const q = new URLSearchParams(search).get('flags');
  if (q) for (const f of q.split(',')) { const n = f.trim(); if (n) flags[n.replace(/^-/, '')] = !n.startsWith('-'); }
  return flags;
}

// The game loads content.js first. Other entry points can use the engine on its own.
declare const Flags: { initial(): Promise<Record<string, boolean>> } | undefined;
export async function loadCloud(doc: Document = document, loc: Location = location): Promise<boolean> {
  let file: Record<string, unknown> | null = null;
  try {
    file = typeof Flags !== 'undefined' && Flags.initial
      ? await Flags.initial()
      : (await (await fetch('flags.json', { cache: 'no-cache' })).json()).flags ?? null;
  } catch { file = null; }
  const flags = flagsFrom(file, loc.search);
  if (!CLOUD_FLAGS.some(f => flags[f])) return false;
  const s = doc.createElement('script');
  s.src = 'cloud.js';
  s.async = true;
  doc.head.append(s);
  return true;
}
