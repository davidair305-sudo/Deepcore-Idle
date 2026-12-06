import { describe, expect, it } from 'vitest';
import { getItem } from '../data/items';
import { getColony } from '../data/world';
import {
  EXPORT_CREDIT_SHARE,
  EXPORT_REP_SHARE,
  EXPORT_TRIP_MS,
  exportBlockReason,
  exportBoard,
  exportFuel,
  exportOrder,
  sendExport,
  shipExportBlock,
} from './exports';
import { addItem, countItem } from './inventory';
import { launchBlockReason } from './ship';
import { enqueue } from './actions';
import { newGame, type GameState } from './state';
import { advance } from './tick';
import { xpForLevel } from './xp';

const NOW = 1_000 * 3_600_000;
const rng = () => 0.999;

function ready(): GameState {
  const s = newGame();
  s.oil.hangar = true;
  s.xp.mining = xpForLevel(30);
  s.xp.refining = xpForLevel(30);
  s.xp.crafting = xpForLevel(30);
  for (const slot of ['hull', 'engines', 'cockpit'] as const) s.ship.parts[slot] = { tier: 'basic', quality: 50 };
  addItem(s.inventory, 'fuel', 50, 40);
  return s;
}

function stock(s: GameState, base: 'union' | 'corporate', i = 0) {
  const o = exportBoard(s, base, NOW).offers[i]!;
  addItem(s.inventory, o.item, 60, o.amount);
  return o;
}

describe('export orders', () => {
  it('posts 3 orders per base for kinds the base pays extra for', () => {
    const s = ready();
    for (const base of ['union', 'corporate'] as const) {
      const offers = exportBoard(s, base, NOW).offers;
      expect(offers).toHaveLength(3);
      for (const o of offers) expect(getColony(base).demand[getItem(o.item).kind] ?? 1).toBeGreaterThan(1);
    }
  });

  it('keeps the same orders for the 8 h window and posts new ones after', () => {
    const s = ready();
    const a = exportBoard(s, 'union', NOW);
    expect(exportBoard(s, 'union', NOW + 3_600_000)).toBe(a);
    expect(exportBoard(s, 'union', NOW + 8 * 3_600_000)).not.toBe(a);
  });

  it('pays above market: value × demand × share, and standing', () => {
    const o = exportOrder('corporate', 'copper');
    const value = getItem('copper').value * o.amount;
    expect(o.credits).toBe(Math.round(value * getColony('corporate').demand.ore! * EXPORT_CREDIT_SHARE));
    expect(o.rep).toBe(Math.round(value * EXPORT_REP_SHARE));
  });

  it('only asks for things a new player can make', () => {
    const s = newGame();
    const offers = [...exportBoard(s, 'corporate', NOW).offers, ...exportBoard(s, 'union', NOW).offers];
    expect(offers.length).toBeGreaterThan(0);
    for (const o of offers) {
      const it = getItem(o.item) as { miningLevel?: number; refiningLevel?: number; craftingLevel?: number };
      expect(it.miningLevel ?? it.refiningLevel ?? it.craftingLevel ?? 1).toBe(1);
      expect(o.item).not.toBe('roughGem');
    }
  });
});

describe('export runs', () => {
  it('need hull, engines and cockpit, not landing gear', () => {
    const s = ready();
    expect(shipExportBlock(s)).toBeNull();
    delete s.ship.parts.cockpit;
    expect(shipExportBlock(s)).toMatch(/cockpit/);
  });

  it('need the goods and belt-hop fuel', () => {
    const s = ready();
    expect(exportBlockReason(s, 'union', 0, NOW)).toMatch(/^Need \d+ more/);
    stock(s, 'union');
    s.inventory.fuel = {};
    expect(exportBlockReason(s, 'union', 0, NOW)).toMatch(/fuel/);
  });

  it('take goods and fuel, fly without a queue slot, and pay out when back', () => {
    const s = ready();
    const o = stock(s, 'union');
    const fuel = exportFuel(s);
    expect(sendExport(s, 'union', 0, NOW)).toEqual({ ok: true });
    expect(countItem(s.inventory, o.item)).toBe(0);
    expect(countItem(s.inventory, 'fuel')).toBe(40 - fuel);
    // The queue still runs at the same time.
    expect(enqueue(s, { kind: 'mine', target: 'copper' })).toBeNull();
    const credits = s.credits;
    advance(s, EXPORT_TRIP_MS.union! - 1000, rng);
    expect(s.exports.run).not.toBeNull();
    const r = advance(s, 2000, rng);
    expect(r.events.some((e) => e.type === 'exported')).toBe(true);
    expect(s.exports.run).toBeNull();
    expect(s.credits - credits).toBeGreaterThanOrEqual(o.credits);
    expect(s.rep.authority).toBeGreaterThanOrEqual(o.rep);
    expect(s.exports.done).toBe(1);
  });

  it('finish offline in one long advance', () => {
    const s = ready();
    stock(s, 'corporate');
    sendExport(s, 'corporate', 0, NOW);
    advance(s, 10 * 3_600_000, rng);
    expect(s.exports.run).toBeNull();
  });

  it('one at a time, each order once, and no launch while out', () => {
    const s = ready();
    stock(s, 'union', 0);
    stock(s, 'union', 1);
    sendExport(s, 'union', 0, NOW);
    expect(exportBlockReason(s, 'union', 1, NOW)).toMatch(/out on an export/);
    s.ship.parts.landingGear = { tier: 'basic', quality: 50 };
    addItem(s.inventory, 'fuel', 50, 500);
    expect(launchBlockReason(s, 'abandoned')).toMatch(/export run/);
    advance(s, EXPORT_TRIP_MS.union!, rng);
    expect(exportBlockReason(s, 'union', 0, NOW)).toBe('Already delivered');
    expect(exportBlockReason(s, 'union', 1, NOW)).toBeNull();
  });
});
