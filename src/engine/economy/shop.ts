// The star shop: what stars can buy. Rides (rides.json, bought in the garage) and, from content/shop.json, garage
// upgrades and prizes. Spending is behind the `economy` flag until prizes and upgrades are built out (RULES.md section 7).
//
// Each purchase is one wallet transaction with the reward key `buy:<kind>:<id>`, so a double tap or a reload can never
// buy the same thing twice, and the balance never goes below zero. Owning something is the ledger saying it was bought.
import type { Wallet, Result } from './index';

export type ShopKind = 'ride' | 'upgrade' | 'prize';
export type ShopItem = { id: string; kind: ShopKind; name: string; price: number; status?: 'ready' | 'soon'; emoji?: string };

export type Shop = {
  items(kind?: ShopKind): ShopItem[];
  /** True when the family owns it: bought, or free (no price). */
  owns(kind: ShopKind, id: string): boolean;
  canAfford(kind: ShopKind, id: string): boolean;
  buy(kind: ShopKind, id: string): Result | { ok: false; why: 'unknown' | 'soon'; balance: number };
};

export const refOf = (kind: ShopKind, id: string) => `${kind}:${id}`;

export function createShop(o: { wallet: Wallet; items: () => ShopItem[]; profileId?: string }): Shop {
  const profile = o.profileId ?? 'family';
  const find = (kind: ShopKind, id: string) => o.items().find(i => i.kind === kind && i.id === id);
  const owns = (kind: ShopKind, id: string) => { const it = find(kind, id); return !!it && (!it.price || o.wallet.bought(profile).includes(refOf(kind, id))); };
  return {
    items: kind => o.items().filter(i => !kind || i.kind === kind),
    owns,
    canAfford: (kind, id) => { const it = find(kind, id); return !!it && (owns(kind, id) || o.wallet.balance(profile) >= it.price); },
    buy(kind, id) {
      const it = find(kind, id), balance = o.wallet.balance(profile);
      if (!it) return { ok: false, why: 'unknown', balance };
      if (it.status === 'soon') return { ok: false, why: 'soon', balance };
      return o.wallet.apply({ rewardKey: 'buy:' + refOf(kind, id), amount: -it.price, reason: 'purchase', ref: refOf(kind, id), profileId: profile });
    },
  };
}
