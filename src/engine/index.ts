// The engine bundle. Built by Vite into engine.js and loaded as a plain script before the game script, as window.GrooEngine.
// The game script still holds most of the game; engines take over from it step by step (docs/MIGRATION.md).
import { STILL_MPH } from './world/motion';
import { createBus } from './events';
import { createClock } from './clock';
import { createRng, seedFrom } from './rng';
import { createSession } from './session';
import { createEncounters } from './encounters';
import { browserGPS, createWorld, fromTiles, routeSimulator } from './world';
import { createSaved } from './saved';
import { loadCloud } from './cloud-loader';

export { createBus, createClock, createRng, seedFrom, createSession, createEncounters, createWorld, browserGPS, routeSimulator, fromTiles };
export type { GameEvent, EventBus, EncounterKind, Mode, Panel } from './events';
export type { Clock } from './clock';
export type { Rng } from './rng';
export type { Session, Phase } from './session';
export type { EncounterModule, EncounterEngine } from './encounters';
export type { World, Fix, RawFix, LocationProvider, Place, Surroundings } from './world';
export { miles } from './world';
export { createSaved, VERSION as SAVED_VERSION } from './saved';
export type { Saved, SavedName } from './saved';
export { createCollection, cardsFrom, isNight, UNCOMMON_AFTER } from './collections';
export type { Card, Collection, Where, Find, Category } from './collections';
export { createWallet, earnStars, earnGems, STARS, GEMS } from './economy';
export type { Shop, ShopItem } from './economy/shop';
export { checkBundle } from '../content/schema';
export { loadPassenger, loadScreens, loadAi, loadSurprises, loadTesla, loadShop, loadConvert, loadGarage, loadWelcome, loadTogether, loadOverlay, loadHeyGroo } from './lazy';
export { gapsFrom } from './beats/scheduler';
export { LEVELS, MIX, levelOf, nextDifficulty } from './questions/mix';
export { createVoice, createGate, scriptedSpeech, serverSpeech, onDeviceSpeech, understand, matchAnswer, openMicrophone } from './voice';
export type { OnDeviceSpeech, BrowserMic, Voice, Gate, SpeechToText, Microphone, Audience, Result as VoiceResult, Understanding, Command } from './voice';
export type { GrooScreens, GrooAi, GrooSurprises, GrooTesla } from './lazy';
export type { Wallet, Tx, Reason } from './economy';

/** The one store for everything kept on this device (GrooEngine.saved). Other scripts use it as soon as engine.js has loaded. */
export const saved = createSaved();

// F7: cloud sync and car pairing, only when their flags are on (src/engine/cloud-loader.ts).
export { flagsFrom } from './cloud-loader';
if (typeof document !== 'undefined' && typeof fetch === 'function') void loadCloud().catch(() => false);

/** Everything one adventure needs, made from the address: ?sim (a route in routes/), ?speed, ?nospeed and ?seed. */
export function start(params: URLSearchParams = new URLSearchParams(location.search)) {
  const sim = params.get('sim');
  const clock = createClock(sim ? Number(params.get('speed')) || 1 : 1);
  const seed = seedFrom(params.get('seed'));
  const bus = createBus();
  const rng = createRng(seed);
  const session = createSession(bus, clock);
  const provider = sim ? routeSimulator(sim, clock, { noSpeed: params.get('nospeed') === '1' }) : browserGPS(clock);
  const world = createWorld(bus, clock, provider);
  const encounters = createEncounters(session);
  return { bus, clock, rng, seed, session, world, encounters, sim, saved };
}

/**
 * Is the car parked, before the trip starts? The front page (front.js) has its own location watch, on its own bus, so
 * nothing it sees reaches the trip (distance, hard braking, places). Unknown speed is neither confirmed movement nor proof of parking.
 */
export function parkedWatch() {
  const clock = createClock(1), world = createWorld(createBus(), clock, browserGPS(clock, { pollMs: 1000 }));
  world.start();
  return { fix: world.fix, parked: () => world.parked(), status: () => world.status(), driving: () => { const f = world.fix(); return !!f && f.mph != null && f.mph >= STILL_MPH && clock.now() - f.at <= 15000; }, stop: () => world.stop() };
}
