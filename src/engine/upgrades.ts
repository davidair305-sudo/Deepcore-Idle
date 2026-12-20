import { LIVERIES, getLivery, isLiveryId, type Livery } from '../data/liveries';
import { UPGRADE_LEVEL_STEP, getUpgrade } from '../data/upgrades';
import { SKILLS } from '../data/world';
import { level } from './actions';
import { homeRank } from './perks';
import type { GameState } from './state';

// D30 credit sinks: colony works upgrades and liveries.

export type Outcome = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): Outcome => ({ ok: false, reason });

export const upgradeLevel = (s: GameState, id: string): number => s.upgrades[id] ?? 0;

/** Why the next level of an upgrade can't be bought, or null if it can. */
export function upgradeBlockReason(s: GameState, id: string): string | null {
  const u = getUpgrade(id);
  if (!u) return 'No such upgrade';
  const lv = upgradeLevel(s, id);
  if (lv >= u.prices.length) return 'Fully upgraded';
  const need = UPGRADE_LEVEL_STEP * (lv + 1);
  if (level(s, u.skill) < need) return `Needs ${SKILLS.find((k) => k.id === u.skill)!.name} ${need}`;
  const price = u.prices[lv]!;
  if (s.credits < price) return `Needs ${price.toLocaleString('en-US')} cr`;
  return null;
}

export function buyUpgrade(s: GameState, id: string): Outcome {
  const reason = upgradeBlockReason(s, id);
  if (reason) return fail(reason);
  const lv = upgradeLevel(s, id);
  s.credits -= getUpgrade(id)!.prices[lv]!;
  s.upgrades[id] = lv + 1;
  return { ok: true };
}

/** Why a livery can't be used yet, or null if it's unlocked. */
export function liveryLockReason(s: GameState, l: Livery): string | null {
  const src = l.source;
  switch (src.kind) {
    case 'free':
      return null;
    case 'rank':
      return homeRank(s) >= src.rank ? null : `Reach rank ${src.rank}`;
    case 'buy':
      return s.ship.liveries.includes(l.id) ? null : `Buy for ${src.price.toLocaleString('en-US')} cr`;
    case 'achievement':
      return s.records.achievements.includes(src.id) ? null : 'Earn the Masterwork achievement';
    case 'prestige':
      return s.ship.awarded ? null : 'Full prestige: rank 10 and the oil depot open';
  }
}

export const unlockedLiveries = (s: GameState): Livery[] => LIVERIES.filter((l) => liveryLockReason(s, l) === null);

export function buyLivery(s: GameState, id: string): Outcome {
  if (!isLiveryId(id)) return fail('No such livery');
  const l = getLivery(id);
  if (l.source.kind !== 'buy') return fail(`${l.name} can't be bought`);
  if (s.ship.liveries.includes(id)) return fail('Already yours');
  if (s.credits < l.source.price) return fail(`Needs ${l.source.price.toLocaleString('en-US')} cr`);
  s.credits -= l.source.price;
  s.ship.liveries.push(id);
  return { ok: true };
}

export function setLivery(s: GameState, id: string): Outcome {
  if (!isLiveryId(id)) return fail('No such livery');
  const reason = liveryLockReason(s, getLivery(id));
  if (reason) return fail(reason);
  s.ship.livery = id;
  return { ok: true };
}
