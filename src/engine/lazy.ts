// Loads a plain script the first time it is needed, and never before: the parked screens (screens.js, React), Juniper's
// AI layer (ai.js) and the surprise layer (surprises.js). The engine only knows their shape (import type), so none is in engine.js.
import type * as Screens from '../screens/index';
import type * as Ai from './ai/index';
import type * as Surprises from '../surprises/index';
import type * as Tesla from '../tesla/index';
import type * as Hear from '../hear/index';
import type * as Shop from '../shop/index';
import type * as Convert from '../convert/index';
import type * as Welcome from '../welcome/index';
export type GrooScreens = typeof Screens;
export type GrooAi = typeof Ai;
export type GrooSurprises = typeof Surprises;
export type GrooTesla = typeof Tesla;
export type GrooHear = typeof Hear;
export type GrooShop = typeof Shop;
export type GrooConvert = typeof Convert;
export type GrooWelcome = typeof Welcome;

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
/** On-device listening's recognizer (hear.js); GrooEngine.onDeviceSpeech() loads it on first use. */
export const loadHear = (src = 'hear.js') => load<GrooHear>(src, 'GrooHear');
/** Greetings by tier and what each rider has seen (welcome.js, welcomeTiers flag). */
export const loadWelcome = (src = 'welcome.js') => load<GrooWelcome>(src, 'GrooWelcome');
/** Ask Groo (ask.js, a plain script beside the game page that sets window.GrooAsk); fetched on the first tap. */
// The family layer (together.js, a plain script): roll call, turns, pacing and family games, fetched when a trip starts.
export const loadTogether = (src = 'together.js') => load<unknown>(src, 'GrooTogether');
// The tester overlay (overlay.js): seconds since the last beat, the longest gap, what was heard. Tester mode only.
export const loadOverlay = (src = 'overlay.js') => load<{ start(o: unknown): void }>(src, 'GrooOverlay');
// Hey Groo (heygroo.js): a player's own question, answered by Juniper's AI and cloud voice. Only on the owner's tester car.
export const loadHeyGroo = (src = 'heygroo.js') => load<{ create(o: unknown): unknown }>(src, 'GrooHeyGroo');
export const loadAsk = (src = 'ask.js') => load<{ open(): void; close(): void }>(src, 'GrooAsk');
/** The garage screen's rules (garage.js, a plain script that sets window.GrooGarage); fetched the first time it opens. */
export const loadGarage = (src = 'garage.js') => load<{ show(): Promise<void>; startWith(f: () => void): void; backTo(f: (() => void) | null): void; trip(back: () => void): Promise<void>; close(): void }>(src, 'GrooGarage');
/** The star shop (shop.js); the garage loads it when it opens. */
export const loadShop = (src = 'shop.js') => load<GrooShop>(src, 'GrooShop');
/** The one-off hearts-to-stars move (convert.js); loaded only when old counts exist. */
export const loadConvert = (src = 'convert.js') => load<GrooConvert>(src, 'GrooConvert');
