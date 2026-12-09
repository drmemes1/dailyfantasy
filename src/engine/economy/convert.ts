// The one-off move to one currency (December 2026): kindness hearts and calm-driving points a family earned before
// stars become stars in the ledger (3 per heart, 1 per calm point), under their own reward keys, so it can never count
// twice. Then the old counts are cleared. Built into convert.js: the game fetches it only when old counts exist.
import type { Wallet } from './index';
import type { Saved } from '../saved';

export function convertOldScore(wallet: Wallet, saved: Saved): number {
  const sc = saved.get('score'), hearts = sc.hearts || 0, calm = sc.calm || 0;
  let added = 0;
  if (hearts > 0 && wallet.apply({ rewardKey: 'convert:hearts', amount: hearts * 3, reason: 'kindness', ref: 'kindness' }).ok) added += hearts * 3;
  if (calm > 0 && wallet.apply({ rewardKey: 'convert:calm', amount: calm, reason: 'calm', ref: 'calm' }).ok) added += calm;
  saved.set('score', { ...sc, hearts: 0, calm: 0 });
  return added;
}
