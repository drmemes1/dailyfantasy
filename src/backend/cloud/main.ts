// cloud.js: loaded by engine.js only when the cloudSync or devicePairing flag is on (src/engine/cloud-loader.ts).
// With a linked car and cloudSync on, it starts cloud sync behind GrooEngine.saved. Without a backend configured, or
// without a link, it does nothing and the game plays as a guest, exactly as before.
import { getClient } from '../client';
import { flagsFrom } from '../../engine/cloud-loader';
import { CloudSync, localMeta, type SyncStatus } from './provider';
import { clearLink, deviceCaller, readLink } from './link';

declare global { interface Window { GrooEngine?: any; GrooCloud?: any } }

async function flags(): Promise<Record<string, boolean>> {
  let file = null;
  try { file = (await (await fetch('flags.json', { cache: 'no-cache' })).json()).flags ?? null; } catch { /* none */ }
  return flagsFrom(file, location.search);
}

async function boot() {
  const saved = window.GrooEngine?.saved;
  const f = await flags();
  const sb = await getClient();
  const api: Record<string, unknown> = { flags: f, configured: !!sb, link: () => readLink() };
  window.GrooCloud = api;
  if (!sb || !saved || !f.cloudSync) return;
  const link = readLink();
  if (!link) return;
  const sync = new CloudSync(saved, deviceCaller(sb, link.token), localMeta());
  sync.onStatus((s: SyncStatus) => {
    // The family unlinked this car: forget the secret and carry on as a guest with everything saved here.
    if (s.state === 'stopped' && /not a linked device/.test(s.error ?? '')) { sync.stop(); clearLink(); }
  });
  sync.start();
  Object.assign(api, { sync: () => sync.sync(), status: () => sync.current() });
}

void boot();
