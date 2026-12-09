// Loads a plain script the first time it is needed, and never before: the parked screens (screens.js, React), Juniper's
// AI layer (ai.js) and the surprise layer (surprises.js). The engine only knows their shape (import type), so none is in engine.js.
import type * as Screens from '../screens/index';
import type * as Ai from './ai/index';
import type * as Surprises from '../surprises/index';
import type * as Tesla from '../tesla/index';
export type GrooScreens = typeof Screens;
export type GrooAi = typeof Ai;
export type GrooSurprises = typeof Surprises;
export type GrooTesla = typeof Tesla;

const loading = new Map<string, Promise<unknown>>();
function load<T>(src: string, name: string): Promise<T> {
  const w = globalThis as unknown as Record<string, T | undefined>;
  if (w[name]) return Promise.resolve(w[name] as T);
  let p = loading.get(src) as Promise<T> | undefined;
  if (!p) {
    p = new Promise<T>((ok, fail) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => w[name] ? ok(w[name] as T) : fail(new Error(src + ' did not set ' + name));
      s.onerror = () => { loading.delete(src); s.remove(); fail(new Error(src + ' did not load')); };
      document.head.appendChild(s);
    });
    loading.set(src, p);
  }
  return p;
}
export const loadScreens = (src = 'screens.js') => load<GrooScreens>(src, 'GrooScreens');
export const loadAi = (src = 'ai.js') => load<GrooAi>(src, 'GrooAi');
export const loadSurprises = (src = 'surprises.js') => load<GrooSurprises>(src, 'GrooSurprises');
export const loadTesla = (src = 'tesla.js') => load<GrooTesla>(src, 'GrooTesla');
