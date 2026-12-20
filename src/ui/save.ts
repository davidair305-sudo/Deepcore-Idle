import type { ColonyId, SkillId } from '../data/types';
import { COLONIES, HOME_COLONY } from '../data/world';
import { PARTS, SYSTEMS, TIERS, type Tier } from '../data/ship';
import { newGame, type ActionKind, type GameState } from '../engine/state';
import { unlockedGated } from './unlocks';
import { LIVERIES, isLiveryId } from '../data/liveries';
import { UPGRADES } from '../data/upgrades';
import { FRESH_MS } from '../engine/perks';
import { ACHIEVEMENTS } from '../engine/records';

// Save files (PLAN.md A3): versioned, migrated forward, validated field by
// field so a damaged or old save can't crash the game. Pure functions only;
// store.ts does the actual localStorage reads and writes.

export const SAVE_FORMAT = 'deepcore-save';
/** v1: S4 saves ({ savedAt, state, log }, no format tag). v2: tagged, with settings. */
export const SAVE_VERSION = 2;
export const EXPORT_PREFIX = 'DEEPCORE:';

export interface LogEntry {
  at: number;
  text: string;
  tone: 'good' | 'bad' | 'info';
}

export interface Settings {
  /** Show the next-goal coach card. */
  tips: boolean;
  /** Level-up sounds on the return screen. */
  sound: boolean;
  /** The superintendent's welcome has been seen (it plays once on a new game). */
  introSeen: boolean;
  /** Administrator Varn's Mission desk briefing has been seen. */
  briefingSeen: boolean;
  /** Gated menu sections the player has opened since they unlocked (ui/unlocks.ts); the rest show NEW. */
  seenUnlocks: string[];
  /** Browser notification when the queue runs out while the tab is in the background (D30). */
  notify: boolean;
}

export const defaultSettings = (): Settings => ({ tips: true, sound: true, introSeen: false, briefingSeen: false, seenUnlocks: [], notify: false });

export interface SaveFile {
  format: typeof SAVE_FORMAT;
  version: number;
  savedAt: number;
  state: GameState;
  log: LogEntry[];
  settings: Settings;
}

export type ParseResult = { ok: true; file: SaveFile } | { ok: false; reason: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Rebuild a GameState from untrusted data, keeping only fields that look right. */
export function normalizeState(raw: unknown): GameState {
  const s = newGame();
  if (!isObj(raw)) return s;
  if (isObj(raw.xp)) for (const k of Object.keys(s.xp) as SkillId[]) s.xp[k] = Math.max(0, num(raw.xp[k], 0));
  s.credits = Math.max(0, num(raw.credits, 0));
  // One colony standing (D28): standing earned at the other bases in older saves is folded in.
  if (isObj(raw.rep)) s.rep[HOME_COLONY] = (Object.keys(s.rep) as ColonyId[]).reduce((a, k) => a + Math.max(0, num((raw.rep as Record<string, unknown>)[k], 0)), 0);
  // Everything happens at the main base (D28); s.colony stays HOME_COLONY.
  if (isObj(raw.inventory))
    for (const [item, stacks] of Object.entries(raw.inventory)) {
      if (!isObj(stacks)) continue;
      const clean: Record<number, number> = {};
      for (const [q, n] of Object.entries(stacks)) {
        const qq = Number(q);
        if (Number.isInteger(qq) && qq >= 1 && qq <= 100 && Number.isInteger(n) && (n as number) > 0) clean[qq] = n as number;
      }
      if (Object.keys(clean).length) s.inventory[item] = clean;
    }
  if (Array.isArray(raw.kits)) s.kits = [...new Set(['starterKit', ...raw.kits.filter((k): k is string => typeof k === 'string')])];
  const kinds: ActionKind[] = ['mine', 'refine', 'craft', 'sell', 'assemble'];
  if (Array.isArray(raw.queue))
    s.queue = raw.queue
      .filter((q): q is Record<string, unknown> => isObj(q) && kinds.includes(q.kind as ActionKind) && typeof q.target === 'string')
      .map((q) => ({
        kind: q.kind as ActionKind,
        target: q.target as string,
        colony: HOME_COLONY,
        durationMs: typeof q.durationMs === 'number' && q.durationMs > 0 ? q.durationMs : null,
        pick: q.pick === 'highest' ? 'highest' : 'lowest',
        elapsedMs: Math.max(0, num(q.elapsedMs, 0)),
        done: Math.max(0, num(q.done, 0)),
      }));
  s.queueSlots = Math.max(1, Math.min(3, Math.floor(num(raw.queueSlots, 1))));
  s.progressMs = Math.max(0, num(raw.progressMs, 0));
  s.momentumMs = Math.max(0, num(raw.momentumMs, 0));
  for (const key of ['depletion', 'oreCarry'] as const)
    if (isObj(raw[key])) for (const [k, v] of Object.entries(raw[key] as object)) if (typeof v === 'number' && Number.isFinite(v)) s[key][k] = v;
  if (isObj(raw.buffs)) s.buffs = { richVein: Math.max(0, num(raw.buffs.richVein, 0)), slowed: Math.max(0, num(raw.buffs.slowed, 0)), fresh: Math.max(0, Math.min(FRESH_MS, num(raw.buffs.fresh, 0))) };
  if (Array.isArray(raw.stall))
    s.stall = raw.stall
      .filter((w): w is Record<string, unknown> => isObj(w) && typeof w.item === 'string')
      .slice(0, 6)
      .map((w) => ({ item: w.item as string, price: Math.max(0.25, Math.min(3, num(w.price, 1))), pick: w.pick === 'highest' ? 'highest' : 'lowest' }));
  if (isObj(raw.oil))
    s.oil = {
      step: Math.max(0, Math.floor(num(raw.oil.step, 0))),
      sales: Math.max(0, num(raw.oil.sales, 0)),
      token: raw.oil.token === true,
      hangar: raw.oil.hangar === true,
      oilDepot: raw.oil.oilDepot === true,
    };
  if (isObj(raw.boards)) s.boards = raw.boards as GameState['boards'];
  if (isObj(raw.ship)) {
    const sh = raw.ship;
    if (isObj(sh.parts))
      for (const p of PARTS) {
        const v = sh.parts[p.id];
        if (isObj(v) && typeof v.tier === 'string' && v.tier in TIERS) s.ship.parts[p.id] = { tier: v.tier as Tier, quality: Math.max(1, Math.min(100, Math.round(num(v.quality, 1)))) };
      }
    if (Array.isArray(sh.systems)) s.ship.systems = SYSTEMS.map((x) => x.id).filter((id) => (sh.systems as unknown[]).includes(id));
    s.ship.repairBill = Math.max(0, num(sh.repairBill, 0));
    s.ship.arrived = sh.arrived === true;
    s.ship.launches = Math.max(0, Math.floor(num(sh.launches, 0)));
    s.ship.crashes = Math.max(0, Math.floor(num(sh.crashes, 0)));
    s.ship.robot = sh.robot === true;
    s.ship.awarded = sh.awarded === true;
    if (Array.isArray(sh.liveries)) s.ship.liveries = LIVERIES.filter((l) => l.source.kind === 'buy' && (sh.liveries as unknown[]).includes(l.id)).map((l) => l.id);
    if (typeof sh.livery === 'string' && isLiveryId(sh.livery)) s.ship.livery = sh.livery;
  }
  // D30. Saves from before the starter task count it as done once any mining has happened.
  s.starterDone = raw.starterDone === true || (raw.starterDone === undefined && s.xp.mining > 0);
  if (isObj(raw.upgrades))
    for (const u of UPGRADES) {
      const v = Math.floor(num(raw.upgrades[u.id], 0));
      if (v > 0) s.upgrades[u.id] = Math.min(u.prices.length, v);
    }
  if (isObj(raw.records)) {
    const r = raw.records;
    for (const key of ['best', 'made'] as const)
      if (isObj(r[key])) for (const [k, v] of Object.entries(r[key] as object)) if (typeof v === 'number' && Number.isFinite(v) && v > 0) s.records[key][k] = v;
    s.records.sold = Math.max(0, num(r.sold, 0));
    if (Array.isArray(r.achievements)) s.records.achievements = ACHIEVEMENTS.map((a) => a.id).filter((id) => (r.achievements as unknown[]).includes(id));
  }
  if (isObj(raw.exports)) {
    const ex = raw.exports;
    if (isObj(ex.boards)) s.exports.boards = ex.boards as GameState['exports']['boards'];
    const r = ex.run;
    if (isObj(r) && typeof r.item === 'string' && COLONIES.some((c) => c.id === r.base))
      s.exports.run = {
        base: r.base as ColonyId,
        item: r.item,
        amount: Math.max(0, Math.floor(num(r.amount, 0))),
        credits: Math.max(0, num(r.credits, 0)),
        rep: Math.max(0, num(r.rep, 0)),
        remainingMs: Math.max(0, num(r.remainingMs, 0)),
      };
    s.exports.done = Math.max(0, Math.floor(num(ex.done, 0)));
  }
  // Queue slots follow the installed systems.
  s.queueSlots = Math.max(s.queueSlots, 1 + s.ship.systems.length);
  return s;
}

function normalizeLog(raw: unknown): LogEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is Record<string, unknown> => isObj(e) && typeof e.text === 'string')
    .slice(0, 60)
    .map((e) => ({ at: num(e.at, 0), text: e.text as string, tone: e.tone === 'good' || e.tone === 'bad' ? e.tone : 'info' }));
}

/** Parse any save we've ever written (or an export code) into the current format. */
export function parseSave(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'That save is damaged (not valid data).' };
  }
  if (!isObj(raw)) return { ok: false, reason: 'That isn’t a Deepcore save.' };
  let version: number;
  if (raw.format === SAVE_FORMAT) version = num(raw.version, 0);
  else if (isObj(raw.state) && 'savedAt' in raw) version = 1; // S4 saves had no format tag
  else return { ok: false, reason: 'That isn’t a Deepcore save.' };
  if (version > SAVE_VERSION) return { ok: false, reason: 'That save is from a newer version of the game. Refresh to update first.' };
  if (version < 1) return { ok: false, reason: 'That save’s version is unknown.' };
  // Migrations run in order; v1 → v2 only adds the tag and settings, handled by normalising below.
  const state = normalizeState(raw.state);
  return {
    ok: true,
    file: {
      format: SAVE_FORMAT,
      version: SAVE_VERSION,
      savedAt: num(raw.savedAt, Date.now()),
      state,
      log: normalizeLog(raw.log),
      settings: {
        ...defaultSettings(),
        ...(isObj(raw.settings) ? { tips: raw.settings.tips !== false, sound: raw.settings.sound !== false, introSeen: raw.settings.introSeen === true, briefingSeen: raw.settings.briefingSeen === true, notify: raw.settings.notify === true } : {}),
        // Saves from before gradual unlocks: everything already open counts as seen, so no NEW badges appear at once.
        seenUnlocks: isObj(raw.settings) && Array.isArray(raw.settings.seenUnlocks) ? raw.settings.seenUnlocks.filter((x): x is string => typeof x === 'string') : unlockedGated(state),
      },
    },
  };
}

export function serialize(file: Omit<SaveFile, 'format' | 'version'>): string {
  return JSON.stringify({ format: SAVE_FORMAT, version: SAVE_VERSION, ...file });
}

/** A copy-pasteable code: prefix + base64 of the save JSON. */
export function encodeExport(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return EXPORT_PREFIX + btoa(bin);
}

export function decodeExport(code: string): ParseResult {
  const t = code.trim();
  if (!t.startsWith(EXPORT_PREFIX)) return t.startsWith('{') ? parseSave(t) : { ok: false, reason: 'That code doesn’t start with DEEPCORE:' };
  try {
    const bin = atob(t.slice(EXPORT_PREFIX.length).replace(/\s+/g, ''));
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    return parseSave(json);
  } catch {
    return { ok: false, reason: 'That code is damaged or incomplete.' };
  }
}
