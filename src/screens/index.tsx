// The parked screens, in React (step F5 of docs/MIGRATION.md). Built into its own script, screens.js, which sets
// window.GrooScreens. The car view never loads it at start: GrooEngine.loadScreens() fetches it the first time a
// parked screen needs it, so the car screen's start-up JavaScript stays the same size (decision D1).
// Screens only draw: the rules stay in the engines, and the game scripts pass in what to show.
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { CardBook, type BookProps } from './CardBook';
import { Moments, type MomentsProps } from './Moments';
import { Planner } from "../navigation/Planner";
import { Frame, Home, GrownUps, FirstVisit, type HomeProps, type GrownUpsProps, type FirstVisitProps } from './Front';
import { Garage, type GarageProps } from './Garage';

const roots = new WeakMap<Element, Root>();
/** Draws into a box now (not at the next frame), so whoever asked can rely on what is on screen. */
function show(el: Element, node: ReactNode) {
  let r = roots.get(el);
  if (!r) { el.replaceChildren(); r = createRoot(el); roots.set(el, r); }
  flushSync(() => r.render(node));
}

export const book = (el: Element, p: BookProps) => show(el, <CardBook {...p} />);
export const moments = (el: Element, p: MomentsProps) => show(el, <Moments {...p} />);
export const home = (el: Element, p: HomeProps) => show(el, <Home {...p} />);
export const grownUps = (el: Element, p: GrownUpsProps) => show(el, <GrownUps {...p} />);
export const firstVisit = (el: Element, p: FirstVisitProps) => show(el, <FirstVisit {...p} />);
export const garage = (el: Element, p: GarageProps) => show(el, <Garage {...p} />);
export type { BookProps, MomentsProps, HomeProps, GrownUpsProps, FirstVisitProps, GarageProps };

export { guide } from '../navigation/guide';
export function clearHome(el: Element) { roots.get(el)?.unmount(); roots.delete(el); }

// Reuse the same trip-only consent and search form on an already running ride.
export function planRide(el: HTMLDialogElement, props: Parameters<typeof Planner>[0]) {
  el.oncancel = e => { e.preventDefault(); props.close(); };
  show(el, <Frame label="GPS directions"><Planner {...props}/></Frame>);
  el.showModal();
}
