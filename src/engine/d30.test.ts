import { describe, expect, it } from 'vitest';
import { LIVERIES, getLivery } from '../data/liveries';
import { HOME_COLONY } from '../data/world';
import { MINE_TIME_MS, REFINE_TIME_MS, actionTimeMs, startAction } from './actions';
import { STARTER, starterBlockReason, turnInStarter } from './contracts';
import { addItem, countItem } from './inventory';
import { FULL_OFFLINE_MS, applyOffline, effectiveOfflineMs } from './offline';
import { FRESH_MS, FRESH_SPEED, fullOfflineMs, perkSpeed, rankSpeed } from './perks';
import { ACHIEVEMENTS, checkAchievements } from './records';
import { repForRank } from './reputation';
import { newGame } from './state';
import { advance } from './tick';
import { buyLivery, buyUpgrade, liveryLockReason, setLivery, upgradeBlockReason } from './upgrades';
import { xpForLevel } from './xp';

const HOUR = 3_600_000;
const quietRng = () => 0.999;

describe('D30 speed perks', () => {
  it('starts with no bonus', () => {
    const s = newGame();
    expect(perkSpeed(s, 'mining')).toBe(1);
    startAction(s, { kind: 'mine', target: 'copper', durationMs: null });
    expect(actionTimeMs(s, s.queue[0]!)).toBe(MINE_TIME_MS);
  });

  it('adds rank perks: every rank gives something', () => {
    expect(rankSpeed(1, 'trading')).toBeCloseTo(0.05);
    expect(rankSpeed(9, 'refining')).toBeCloseTo(0.15);
    expect(rankSpeed(9, 'mining')).toBeCloseTo(0.1);
    const s = newGame();
    s.rep[HOME_COLONY] = repForRank(2);
    startAction(s, { kind: 'refine', target: 'bronze', durationMs: null });
    expect(actionTimeMs(s, s.queue[0]!)).toBeCloseTo(REFINE_TIME_MS / 1.05);
  });

  it('adds skill milestones: +2% every 10 levels', () => {
    const s = newGame();
    s.xp.mining = xpForLevel(30);
    expect(perkSpeed(s, 'mining')).toBeCloseTo(1.06);
  });

  it('lengthens the full-rate offline window at ranks 3 and 7', () => {
    const s = newGame();
    expect(fullOfflineMs(s)).toBe(FULL_OFFLINE_MS);
    s.rep[HOME_COLONY] = repForRank(7);
    expect(fullOfflineMs(s)).toBe(32 * HOUR);
    expect(effectiveOfflineMs(40 * HOUR, 32 * HOUR)).toBe(32 * HOUR + 4 * HOUR);
  });

  it('gives a fresh shift after 4 h away: 25% faster for 30 minutes', () => {
    const s = newGame();
    applyOffline(s, 3 * HOUR, quietRng);
    expect(s.buffs.fresh).toBe(0);
    const r = applyOffline(s, 5 * HOUR, quietRng);
    expect(r.fresh).toBe(true);
    expect(s.buffs.fresh).toBe(FRESH_MS);
    expect(perkSpeed(s, 'crafting')).toBeCloseTo(FRESH_SPEED);
    advance(s, FRESH_MS, quietRng);
    expect(s.buffs.fresh).toBe(0);
  });
});

describe('D30 colony works upgrades', () => {
  it('needs credits and the skill level (10 per upgrade level), then speeds that skill up', () => {
    const s = newGame();
    expect(upgradeBlockReason(s, 'drill')).toBe('Needs Mining 10');
    s.xp.mining = xpForLevel(10);
    expect(upgradeBlockReason(s, 'drill')).toBe('Needs 1,500 cr');
    s.credits = 10_000;
    expect(buyUpgrade(s, 'drill')).toEqual({ ok: true });
    expect(s.credits).toBe(8_500);
    expect(s.upgrades.drill).toBe(1);
    expect(perkSpeed(s, 'mining')).toBeCloseTo(1 + 0.05 + 0.02);
    expect(upgradeBlockReason(s, 'drill')).toBe('Needs Mining 20');
  });
});

describe('D30 liveries', () => {
  it('unlocks by rank, purchase, achievement and prestige', () => {
    const s = newGame();
    const unlocked = () => LIVERIES.filter((l) => liveryLockReason(s, l) === null).map((l) => l.id);
    expect(unlocked()).toEqual(['standard']);
    expect(setLivery(s, 'rust')).toMatchObject({ ok: false });
    s.rep[HOME_COLONY] = repForRank(1);
    expect(setLivery(s, 'rust')).toEqual({ ok: true });
    expect(s.ship.livery).toBe('rust');
    expect(buyLivery(s, 'cyan')).toMatchObject({ ok: false, reason: 'Needs 20,000 cr' });
    s.credits = 25_000;
    expect(buyLivery(s, 'cyan')).toEqual({ ok: true });
    expect(s.credits).toBe(5_000);
    expect(buyLivery(s, 'gold')).toMatchObject({ ok: false });
    expect(liveryLockReason(s, getLivery('gold'))).toMatch(/prestige/i);
    s.ship.awarded = true;
    expect(setLivery(s, 'gold')).toEqual({ ok: true });
    s.records.achievements.push('masterwork');
    expect(unlocked()).toEqual(expect.arrayContaining(['standard', 'rust', 'cyan', 'hazard', 'gold']));
  });
});

describe('D30 starter task', () => {
  it('pays out after 25 copper', () => {
    const s = newGame();
    expect(starterBlockReason(s)).toBe('Need 25 more Copper');
    addItem(s.inventory, 'copper', 10, 30);
    expect(turnInStarter(s)).toEqual({ ok: true });
    expect(countItem(s.inventory, 'copper')).toBe(5);
    expect(s.credits).toBe(STARTER.reward.credits);
    expect(s.rep[HOME_COLONY]).toBe(STARTER.reward.rep);
    expect(s.xp.mining).toBe(STARTER.reward.miningXp);
    expect(turnInStarter(s)).toMatchObject({ ok: false });
  });

  it('takes a new player only a few minutes', () => {
    const s = newGame();
    startAction(s, { kind: 'mine', target: 'copper', durationMs: null });
    advance(s, 4 * 60_000, quietRng);
    expect(starterBlockReason(s)).toBeNull();
  });
});

describe('D30 records and achievements', () => {
  it('records what you make and pays achievements once', () => {
    const s = newGame();
    startAction(s, { kind: 'mine', target: 'copper', durationMs: null });
    const r = advance(s, 60_000, quietRng);
    expect(s.records.made.copper).toBeGreaterThan(0);
    expect(s.records.best.copper).toBeGreaterThan(0);
    expect(r.events.some((e) => e.type === 'achievement' && e.id === 'firstHaul')).toBe(true);
    expect(s.records.achievements).toContain('firstHaul');
    const credits = s.credits;
    expect(checkAchievements(s)).toEqual([]);
    expect(s.credits).toBe(credits);
  });

  it('has unique ids, and Masterwork unlocks the Hazard Amber livery', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    expect(getLivery('hazard').source).toEqual({ kind: 'achievement', id: 'masterwork' });
    expect(ACHIEVEMENTS.find((a) => a.id === 'masterwork')?.livery).toBe('hazard');
  });
});
