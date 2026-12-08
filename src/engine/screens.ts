// Loads the parked screens (screens.js, built from src/screens) the first time one is needed, and never before.
// The engine only knows their shape (import type), so React is not part of engine.js.
import type * as Screens from '../screens/index';
export type GrooScreens = typeof Screens;

let loading: Promise<GrooScreens> | null = null;
export function loadScreens(src = 'screens.js'): Promise<GrooScreens> {
  const w = globalThis as unknown as { GrooScreens?: GrooScreens };
  if (w.GrooScreens) return Promise.resolve(w.GrooScreens);
  return loading ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => w.GrooScreens ? ok(w.GrooScreens) : fail(new Error('screens.js did not set GrooScreens'));
    s.onerror = () => { loading = null; s.remove(); fail(new Error('screens.js did not load')); };
    document.head.appendChild(s);
  });
}
