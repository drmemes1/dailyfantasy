// cloud.js: loaded by engine.js only when the cloudSync or devicePairing flag is on (src/engine/cloud-loader.ts).
// With a linked car and cloudSync on, it starts cloud sync behind GrooEngine.saved. With devicePairing on, the start
// screen offers "Link this car" while parked (pair.ts). Without a backend configured, or without a link, it does
// nothing and the game plays as a guest, exactly as before.
import { getClient } from '../client';
import { flagsFrom } from '../../engine/cloud-loader';
import { CloudSync, localMeta, type SyncStatus } from './provider';
import { clearLink, deviceCaller, readLink, writeLink } from './link';
import { mountPairing } from './pair';

declare global { interface Window { GrooEngine?: any; GrooCloud?: any } }
// The game's adventure (index.html: const E = GrooEngine.start(...)), shared by the page's plain scripts.
declare const E: { world?: { parked(): boolean } } | undefined;

async function flags(): Promise<Record<string, boolean>> {
  let file = null;
  try { file = (await (await fetch('flags.json', { cache: 'no-cache' })).json()).flags ?? null; } catch { /* none */ }
  return flagsFrom(file, location.search);
}

/** Parked, as the game sees it. Before the adventure exists, or if anything is unclear, the car counts as moving. */
function parked(): boolean {
  try { return typeof E !== 'undefined' && !!E?.world?.parked(); } catch { return false; }
}

async function boot() {
  const saved = window.GrooEngine?.saved;
  const f = await flags();
  const sb = await getClient();
  let sync: CloudSync | null = null;
  const api: Record<string, unknown> = {
    flags: f, configured: !!sb, link: () => readLink(),
    sync: () => sync?.sync(), status: () => sync?.current() ?? null,
  };
  window.GrooCloud = api;
  if (!sb || !saved) return;

  const forget = () => { sync?.stop(); sync = null; clearLink(); };
  const startSync = () => {
    if (!f.cloudSync || sync) return;
    const link = readLink();
    if (!link) return;
    sync = new CloudSync(saved, deviceCaller(sb, link.token), localMeta());
    sync.onStatus((s: SyncStatus) => {
      // The family unlinked this car: forget the secret and carry on as a guest with everything saved here.
      if (s.state === 'stopped' && /not a linked device/.test(s.error ?? '')) forget();
    });
    sync.start();   // a car's first sync sends everything it has: that is how a guest's progress joins the family
  };
  startSync();

  if (f.devicePairing) {
    // Built once in #pairhost; front.js shows it inside Grown-ups (a grown-up action, never on Home).
    const host = document.getElementById('pairhost');
    if (!host) return;
    host.hidden = false;
    mountPairing(document, host, {
      rpc: (fn, args) => sb.rpc(fn, args),
      parked,
      link: readLink,
      onLinked: link => { writeLink(link); startSync(); },
      onUnlinked: forget,
      accountUrl: location.origin + '/account',
    });
  }
}

void boot();
