import { getUpgrade } from '../data/upgrades';
import { getLivery } from '../data/liveries';
import { buyLivery, buyUpgrade, setLivery } from '../engine/upgrades';
import { getItem } from '../data/items';
import type { ColonyId } from '../data/types';
import { getColony } from '../data/world';
import { sendExport } from '../engine/exports';
import { actionTimeMs, blockReason, enqueue, npcRefineAll, removeStep, startAction, stopAll, targetName } from '../engine/actions';
import { STARTER, deliverContract, turnInOilStep, turnInStarter } from '../engine/contracts';
import { addItem, countItem } from '../engine/inventory';
import { buyKit, donate, sellToBroker } from '../engine/market';
import { listWare, moveWare, setWarePrice, unlistWare } from '../engine/stall';
import type { ActionKind } from '../engine/state';
import { duration, esc, fmt } from './format';
import { nextGoal, type Goal } from './goals';
import { addLog, applyAway, exportCode, importCode, load, resetGame, restoreBackup, rng, save, store, tick } from './store';
import { ui, type CityTab, type MapSite, type Route, type TradeTab } from './uiState';
import { ROUTE_NAMES, coachCard, header, sidebar } from './views/common';
import { GATED, isUnlocked, unlockedGated } from './unlocks';
import { returnScreen } from './views/returnScreen';
import { hangarScreen } from './views/hangar';
import { resultView, rollingView } from './views/launch';
import { launch, launchBlockReason, payRepairs, type LaunchResult } from '../engine/ship';
import { settingsScreen } from './views/settings';
import { dialogueView, type DialogueId } from './views/dialogue';
import { queueScreen } from './views/queue';
import { moveStep, setStepDuration } from '../engine/projection';
import {
  cityScreen,
  craftingScreen,
  inventoryScreen,
  mapScreen,
  miningScreen,
  recordsScreen,
  refiningScreen,
  stallScreen,
} from './views/screens';

// Shell, routing, input handling and the real-time loop.

const ROUTES: Record<Route, () => string> = {
  map: () => mapScreen(store.state),
  mining: () => miningScreen(store.state),
  refining: () => refiningScreen(store.state),
  crafting: () => craftingScreen(store.state),
  stall: () => stallScreen(store.state),
  city: () => cityScreen(store.state, Date.now()),
  inventory: () => inventoryScreen(store.state),
  hangar: () => hangarScreen(store.state),
  settings: () => settingsScreen(),
  queue: () => queueScreen(store.state, Date.now()),
  records: () => recordsScreen(store.state),
};

/** Skill pages lead with their actions; the next-goal card goes below them. */
const SKILL_PAGES = new Set<Route>(['mining', 'refining', 'crafting', 'stall']);

let root: HTMLElement;
let interacting = false;

function noticeBar(): string {
  return store.notice ? `<div class="away"><span>${esc(store.notice)}</span><button class="btn sm ghost" data-act="dismiss-notice">OK</button></div>` : '';
}

function coach(): string {
  if (!store.settings.tips || ui.route === 'settings') return '';
  return coachCard(nextGoal(store.state));
}

function devPanel(): string {
  if (!ui.dev) return '';
  return `<div class="dev"><b>Dev tools</b>
    <button class="btn ghost sm" data-act="dev-ff" data-h="1">+1 h</button>
    <button class="btn ghost sm" data-act="dev-ff" data-h="12">+12 h</button>
    <button class="btn ghost sm" data-act="dev-slots">Queue slots +1</button>
    <button class="btn ghost sm" data-act="dev-cash">+10k credits</button>
    ${ui.preview ? '<button class="btn ghost sm" data-act="dev-ship">Skip to ship test</button>' : ''}
    <button class="btn ghost sm" data-act="dev-away" data-h="8">Pretend away 8 h</button>
    <button class="btn ghost sm" data-act="dev-reset">Reset save</button></div>`;
}

function syncHeaderHeight(): void {
  const h = root.querySelector('.hud')?.getBoundingClientRect().height;
  if (h) document.documentElement.style.setProperty('--hud-h', `${Math.round(h)}px`);
}

/** Gated sections open at the last render; a new one gets a toast and a log line. */
let knownUnlocks: Set<Route> | null = null;

function checkUnlocks(): void {
  const s = store.state;
  // Opening a section clears its NEW badge.
  if (GATED.includes(ui.route) && isUnlocked(s, ui.route) && !store.settings.seenUnlocks.includes(ui.route)) store.settings.seenUnlocks.push(ui.route);
  const now = new Set(unlockedGated(s));
  if (knownUnlocks) {
    const fresh = [...now].filter((r) => !knownUnlocks!.has(r));
    if (fresh.length) {
      const names = fresh.map((r) => ROUTE_NAMES[r]).join(' and ');
      toast(`New in the menu: ${names}`);
      addLog(`Unlocked: ${names}`, 'good');
    }
  }
  knownUnlocks = now;
}

export function render(): void {
  checkUnlocks();
  const s = store.state;
  const main = ROUTES[ui.route]();
  root.innerHTML = `${header(s)}
    <div class="body">
      ${sidebar(s)}
      <main class="main full">${noticeBar()}${devPanel()}<div class="screen">${SKILL_PAGES.has(ui.route) ? `${main}${coach()}` : `${coach()}${main}`}</div></main>
    </div>
    <div class="toast${ui.toast ? ' show' : ''}" role="status">${esc(ui.toast)}</div>`;
  syncHeaderHeight();
  // Varn's briefing: the first time the Mission desk is open (and nothing else is on top).
  if (ui.route === 'city' && ui.cityTab === 'mission' && !store.settings.briefingSeen && !inEl && !rsEl && !lpEl) showIntro('varn');
}

/** In-page "tap again to confirm" (browser confirm pop-ups are blocked in some hosts). */
let armedKey = '';
let armedTimer = 0;
function armed(key: string, prompt: string): boolean {
  if (armedKey === key) {
    armedKey = '';
    return true;
  }
  armedKey = key;
  clearTimeout(armedTimer);
  armedTimer = window.setTimeout(() => (armedKey = ''), 5000);
  toast(prompt);
  return false;
}

let toastTimer = 0;
function toast(text: string): void {
  ui.toast = text;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    ui.toast = '';
    render();
  }, 2600);
}

/** Cheap per-frame updates that don't rebuild the page. */
function updateLive(): void {
  const s = store.state;
  const cur = s.queue[0];
  if (cur) {
    const w = `${Math.min(100, (s.progressMs / actionTimeMsSafe()) * 100).toFixed(1)}%`;
    for (const bar of root.querySelectorAll<HTMLElement>('[data-live="progress"] i')) bar.style.width = w;
  }
  const cr = root.querySelector<HTMLElement>('[data-live="credits"]');
  if (cr) cr.textContent = `${fmt(s.credits)} CR`;
  if (cur?.durationMs != null) for (const tl of root.querySelectorAll<HTMLElement>('[data-live="timeleft"]')) tl.textContent = duration(cur.durationMs - cur.elapsedMs);
  for (const f of root.querySelectorAll<HTMLElement>('[data-live="fresh"]')) f.textContent = duration(s.buffs.fresh);
}

function notifyQueueEmpty(): void {
  if (!store.settings.notify || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    new Notification('Deepcore: shift over', { body: 'Your queue ran out. Pick the next job to keep the crews busy.', tag: 'deepcore-queue' });
  } catch {
    // Some browsers only allow notifications from a service worker; skip quietly.
  }
}

const actionTimeMsSafe = (): number => (store.state.queue[0] ? actionTimeMs(store.state, store.state.queue[0]) : 1);

// ---------- Return screen overlay ----------
// Lives outside the re-rendered shell so its animation plays once.

let rsEl: HTMLElement | null = null;
let rsTimers: number[] = [];
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function beep(): void {
  if (!store.settings.sound) return;
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(523, ctx.currentTime);
    o.frequency.setValueAtTime(784, ctx.currentTime + 0.08);
    g.gain.setValueAtTime(0.06, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.3);
  } catch {
    // Audio can be unavailable or blocked until the player taps; the burst still shows.
  }
}

const delayOf = (el: Element): number => parseFloat((el.closest('[style*="--d"]') as HTMLElement | null)?.style.getPropertyValue('--d') ?? '0') || 0;

function setCount(el: HTMLElement, v: number): void {
  el.textContent = `${el.dataset.sign ?? ''}${fmt(v)}`;
}

function showReturnScreen(): void {
  if (!store.away || rsEl) return;
  rsEl = document.createElement('div');
  rsEl.innerHTML = returnScreen(store.state, store.away, Date.now());
  document.body.appendChild(rsEl);
  document.body.classList.add('rs-open');
  const counts = [...rsEl.querySelectorAll<HTMLElement>('[data-count]')];
  if (reduceMotion()) return skipReturnScreen();
  const t0 = performance.now();
  const tickCounts = (t: number) => {
    let running = false;
    for (const el of counts) {
      const target = Number(el.dataset.count);
      const start = delayOf(el) * 1000;
      const p = Math.max(0, Math.min(1, (t - t0 - start) / 900));
      setCount(el, Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) running = true;
    }
    if (running && rsEl && !rsEl.querySelector('.rs.skip')) requestAnimationFrame(tickCounts);
  };
  requestAnimationFrame(tickCounts);
  for (const el of rsEl.querySelectorAll('[data-levelup]')) rsTimers.push(window.setTimeout(beep, (delayOf(el) + 0.5) * 1000));
}

function skipReturnScreen(): void {
  if (!rsEl) return;
  rsEl.querySelector('.rs')?.classList.add('skip');
  for (const el of rsEl.querySelectorAll<HTMLElement>('[data-count]')) setCount(el, Number(el.dataset.count));
  rsTimers.forEach(clearTimeout);
  rsTimers = [];
}

function closeReturnScreen(): void {
  rsTimers.forEach(clearTimeout);
  rsTimers = [];
  rsEl?.remove();
  rsEl = null;
  store.away = null;
  document.body.classList.remove('rs-open');
}

// ---------- Launch overlay ----------
// The roll is decided the moment you launch (fuel spent, outcome applied and
// saved); the travel scene just plays for a moment before the result shows.

let lpEl: HTMLElement | null = null;
let lpResult: LaunchResult | null = null;
let lpTimer = 0;

function renderLaunch(rolling: boolean): void {
  if (!lpEl || !lpResult) return;
  lpEl.innerHTML = `<div class="rs" role="dialog" aria-modal="true"><div class="rs-panel lp-panel">${
    rolling ? rollingView(lpResult.chance) : resultView(store.state, lpResult)
  }</div></div>`;
}

function doLaunch(): void {
  const r = launch(store.state, 'abandoned', rng);
  if ('error' in r) return toast(r.error);
  lpResult = r;
  const text =
    r.outcome === 'arrived' ? 'Launch: arrived at the abandoned colony!' : r.outcome === 'crash' ? `Launch: crashed. Repairs ${fmt(r.repairBill)} cr` : r.outcome === 'encounter' ? `Launch: ${r.encounter?.text ?? 'encounter'}` : 'Launch: turned back';
  addLog(text, r.outcome === 'arrived' || r.encounter?.good ? 'good' : 'bad');
  save();
  if (!lpEl) {
    lpEl = document.createElement('div');
    document.body.appendChild(lpEl);
    document.body.classList.add('rs-open');
  }
  renderLaunch(!reduceMotion());
  clearTimeout(lpTimer);
  if (!reduceMotion()) lpTimer = window.setTimeout(() => renderLaunch(false), 1800);
}

function closeLaunch(): void {
  clearTimeout(lpTimer);
  lpEl?.remove();
  lpEl = null;
  lpResult = null;
  document.body.classList.remove('rs-open');
}

// ---------- Story dialogues ----------
// Hale's welcome on a new game; Varn's briefing on the first Mission desk visit
// (views/dialogue.ts). Replayable from Settings and the Mission desk.

let inEl: HTMLElement | null = null;
let inStep = 0;
let inId: DialogueId = 'hale';

function renderIntro(): void {
  if (!inEl) return;
  inEl.innerHTML = dialogueView(inId, inStep);
  const log = inEl.querySelector('.rs');
  log?.scrollTo({ top: log.scrollHeight });
  inEl.querySelector<HTMLElement>('.in-acts .btn')?.focus({ preventScroll: true });
}

function showIntro(id: DialogueId = 'hale'): void {
  if (inEl) return;
  inId = id;
  inStep = 0;
  inEl = document.createElement('div');
  document.body.appendChild(inEl);
  document.body.classList.add('rs-open');
  renderIntro();
}

function closeIntro(): void {
  inEl?.remove();
  inEl = null;
  if (inId === 'hale') store.settings.introSeen = true;
  else store.settings.briefingSeen = true;
  save();
  if (!rsEl && !lpEl) document.body.classList.remove('rs-open');
}

const freshGame = (): boolean => {
  const s = store.state;
  return Object.values(s.xp).every((x) => x === 0) && s.queue.length === 0 && Object.keys(s.inventory).length === 0;
};

const targetNameOf = (kind: ActionKind, target: string): string => targetName({ target: kind === 'sell' ? 'stall' : target });
/** Open a goal's screen. Everything happens at the main base (D28), so there's nowhere to move first. */
function goToGoal(g: Goal): void {
  const s = store.state;
  if (g.turnInStarter) {
    const r = turnInStarter(s);
    if (r.ok) addLog(`Hale's starter task handed in: +${fmt(STARTER.reward.credits)} cr`, 'good');
    toast(r.ok ? 'Starter task done! Hale is impressed.' : r.reason);
  }
  // One-tap goals (D30): an idle player's button starts the action.
  if (g.action && s.queue.length === 0) {
    startAction(s, stepInput(g.action.kind, g.action.target, 0));
    const blocked = s.queue[0] ? blockReason(s, s.queue[0]) : null;
    if (blocked) {
      stopAll(s);
      toast(blocked);
    } else toast(`Started: ${g.go.replace('▶ ', '')}`);
  }
  if (g.turnInOil) {
    // Playtest 2026-12-19: this button used to only navigate, so pressing it on
    // City Center did nothing. It hands the step in, then shows the Mission desk.
    const r = turnInOilStep(store.state);
    if (r.ok) addLog('Oil depot contract: step complete', 'good');
    toast(r.ok ? 'Contract step complete!' : r.reason);
  }
  ui.route = g.route;
  if (g.cityTab) ui.cityTab = g.cityTab;
  if (g.hangarSlot) {
    ui.hangarSlot = g.hangarSlot;
    ui.craftTab = 'parts';
  }
}

function stepInput(kind: ActionKind, target: string, hours: number) {
  return { kind, target, durationMs: hours > 0 ? hours * 3_600_000 : null };
}

function onClick(e: MouseEvent): void {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  const s = store.state;
  const d = el.dataset;
  const item = d.item ?? '';
  switch (d.act) {
    case 'panel':
      ui.panel = ui.panel === d.panel ? null : 'log';
      break;
    case 'route':
      ui.route = d.to as Route;
      window.scrollTo(0, 0);
      break;
    case 'site':
      ui.mapSite = d.site as MapSite;
      break;
    case 'back-to-work': {
      // Go to the running action's screen.
      const cur = s.queue[0];
      ui.mapSite = null;
      ui.route = cur ? ({ mine: 'mining', refine: 'refining', craft: 'crafting', sell: 'stall', assemble: 'crafting' } as const)[cur.kind] : 'mining';
      break;
    }
    case 'city-tab':
      ui.cityTab = d.tab as CityTab;
      break;
    case 'trade-tab':
      ui.tradeTab = d.tab as TradeTab;
      break;
    case 'stall-pick':
      ui.stallItem = item;
      break;
    case 'start':
      startAction(s, { kind: d.kind as ActionKind, target: d.target! });
      break;
    case 'queue-pick':
      ui.queuePick = `${d.kind}:${d.target}`;
      break;
    case 'queue-cancel':
      ui.queuePick = null;
      break;
    case 'enqueue': {
      ui.queuePick = null;
      const problem = enqueue(s, stepInput(d.kind as ActionKind, d.target!, Number(d.hours ?? 0)));
      toast(problem ?? `Queued: ${targetNameOf(d.kind as ActionKind, d.target!)}${Number(d.hours) > 0 ? ` for ${d.hours} h` : ''}`);
      break;
    }
    case 'step-up':
    case 'step-down': {
      const err = moveStep(s, Number(d.i), d.act === 'step-up' ? -1 : 1);
      if (err) toast(err);
      break;
    }
    case 'unqueue':
      removeStep(s, Number(d.i));
      break;
    case 'stopall':
      stopAll(s);
      break;
    case 'npc': {
      const got = npcRefineAll(s, d.target!);
      toast(got ? `The NPC refiner handed you ${fmt(got)} ${getItem(d.target!).name}s` : 'Not enough materials');
      if (got) addLog(`NPC refiner made ${fmt(got)} ${getItem(d.target!).name}s`);
      break;
    }
    case 'list':
      if (!listWare(s, item)) toast('All 6 stall slots are full');
      else ui.stallSpot = s.stall.length - 1;
      break;
    case 'stall-spot':
      ui.stallSpot = Number(d.i);
      break;
    case 'unlist':
      unlistWare(s, item);
      break;
    case 'ware-up':
      moveWare(s, item, -1);
      break;
    case 'ware-down':
      moveWare(s, item, 1);
      break;
    case 'ware-reset':
      setWarePrice(s, item, 1);
      break;
    case 'amt-all':
      ui.amounts[item] = countItem(s.inventory, item);
      break;
    case 'donate':
    case 'broker': {
      const n = Math.min(countItem(s.inventory, item), Math.max(1, Math.floor(ui.amounts[item] ?? (d.act === 'donate' ? 1 : countItem(s.inventory, item)))));
      const out = d.act === 'donate' ? donate(s, item, n) : sellToBroker(s, item, n);
      if (out) {
        const text = `${d.act === 'donate' ? 'Donated' : 'Brokered'} ${fmt(n)} ${getItem(item).name}: +${fmt(out.credits)} cr, +${fmt(out.rep)} rep`;
        toast(text);
        addLog(text, 'good');
      }
      delete ui.amounts[item];
      break;
    }
    case 'buykit': {
      const r = buyKit(s, d.kit!);
      toast(r.ok ? 'Kit bought and equipped when usable' : r.reason);
      break;
    }
    case 'upgrade': {
      const r = buyUpgrade(s, d.id!);
      const u = getUpgrade(d.id!);
      if (r.ok && u) addLog(`Upgrade: ${u.name} level ${s.upgrades[u.id]}`, 'good');
      toast(r.ok ? `${u?.name} upgraded` : r.reason);
      break;
    }
    case 'livery-buy': {
      const r = buyLivery(s, d.id!);
      if (r.ok) setLivery(s, d.id!);
      toast(r.ok ? `${getLivery(d.id!).name} bought and applied` : r.reason);
      break;
    }
    case 'livery': {
      const r = setLivery(s, d.id!);
      toast(r.ok ? `Ship painted ${getLivery(d.id!).name}` : r.reason);
      break;
    }
    case 'starter': {
      const r = turnInStarter(s);
      if (r.ok) addLog(`Hale's starter task handed in: +${fmt(STARTER.reward.credits)} cr`, 'good');
      toast(r.ok ? 'Starter task done! Hale is impressed.' : r.reason);
      break;
    }
    case 'oil': {
      const r = turnInOilStep(s);
      if (r.ok) addLog('Oil depot contract: step complete', 'good');
      toast(r.ok ? 'Contract step complete!' : r.reason);
      break;
    }
    case 'contract': {
      const r = deliverContract(s, s.colony, Number(d.i), Date.now());
      toast(r.ok ? 'Contract delivered' : r.reason);
      if (r.ok) addLog('Contract delivered', 'good');
      break;
    }
    case 'open-item':
      ui.openItem = ui.openItem === item ? null : item;
      break;
    case 'dismiss-notice':
      store.notice = '';
      break;
    case 'goal':
      goToGoal(nextGoal(s));
      break;
    case 'hide-tips':
      store.settings.tips = false;
      toast('Tips hidden. Turn them back on in Settings.');
      break;
    // ----- Return screen -----
    case 'rs-skip':
      skipReturnScreen();
      return;
    case 'rs-collect':
    case 'rs-goal':
    case 'rs-change': {
      closeReturnScreen();
      if (d.act === 'rs-goal') goToGoal(nextGoal(s));
      else if (d.act === 'rs-change') ui.route = 'map';
      break;
    }
    // ----- Hangar and launching -----
    case 'hangar-slot':
      ui.hangarSlot = d.slot!;
      break;
    case 'route-parts':
      ui.craftTab = 'parts';
      ui.route = 'crafting';
      break;
    case 'craft-tab':
      ui.craftTab = d.tab as 'items' | 'parts';
      break;
    case 'craft-more':
      ui.showAllCraft = true;
      break;
    case 'toggle-tiers':
      ui.openTiers[d.slot!] = !ui.openTiers[d.slot!];
      break;
    case 'build-slot':
      ui.hangarSlot = d.slot!;
      ui.craftTab = 'parts';
      ui.route = 'crafting';
      requestAnimationFrame(() => document.getElementById('ship-assembly')?.scrollIntoView({ block: 'start' }));
      break;
    case 'send-export': {
      const base = d.base as ColonyId;
      const r = sendExport(s, base, Number(d.i), Date.now());
      if (r.ok) {
        addLog(`Export sent to ${getColony(base).name}. Back in ${duration(s.exports.run!.remainingMs)}.`, 'info');
        toast('Export on its way. Your queue keeps running.');
        save();
      } else toast(r.reason);
      break;
    }
    case 'pay-repairs': {
      const r = payRepairs(s);
      toast(r.ok ? 'Repairs paid. Ready to fly.' : r.reason);
      break;
    }
    case 'launch':
      doLaunch();
      break;
    case 'launch-pay': {
      const r = payRepairs(s);
      if (!r.ok) return toast(r.reason);
      toast('Repairs paid. Ready to fly.');
      save();
      renderLaunch(false);
      render();
      return;
    }
    case 'launch-again':
      closeLaunch();
      if (launchBlockReason(s, 'abandoned')) {
        toast(launchBlockReason(s, 'abandoned')!);
        break;
      }
      doLaunch();
      break;
    case 'launch-close':
      closeLaunch();
      ui.route = s.ship.arrived && !s.queue.length ? 'map' : 'hangar';
      break;
    // ----- Settings -----
    case 'export-show':
      ui.exportText = exportCode();
      break;
    case 'export-copy':
      navigator.clipboard?.writeText(ui.exportText).then(
        () => toast('Export code copied'),
        () => toast('Copy failed: select the code and copy it by hand'),
      );
      return;
    case 'export-file': {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([ui.exportText], { type: 'text/plain' }));
      a.download = `deepcore-save-${new Date().toISOString().slice(0, 10)}.txt`;
      a.click();
      URL.revokeObjectURL(a.href);
      return;
    }
    case 'import': {
      if (!ui.importText.trim()) return toast('Paste an export code first');
      if (!armed('import', 'Tap “Load this save” again to replace this game (it goes to the backup slot)')) break;
      const err = importCode(ui.importText);
      knownUnlocks = null; // a loaded save brings its own unlocks: no toast for them
      toast(err ?? 'Save loaded');
      if (!err) ui.importText = '';
      ui.exportText = '';
      break;
    }
    case 'restore': {
      if (!armed('restore', 'Tap “Restore backup” again to replace your current progress')) break;
      const err = restoreBackup();
      knownUnlocks = null;
      toast(err ?? 'Backup restored');
      ui.exportText = '';
      break;
    }
    case 'reset':
      if (!ui.resetArmed) {
        ui.resetArmed = true;
        break;
      }
      ui.resetArmed = false;
      resetGame();
      ui.route = 'map';
      toast('New game started. The old one is in the backup slot.');
      showIntro();
      break;
    case 'dlg-next':
      inStep++;
      renderIntro();
      return;
    case 'dlg-skip':
    case 'dlg-end': {
      const id = inId;
      closeIntro();
      if (d.act === 'dlg-end' && id === 'hale') ui.route = 'mining';
      break;
    }
    case 'dlg-replay':
      showIntro(d.id === 'varn' ? 'varn' : 'hale');
      return;
    case 'dev-ff':
      tick(Number(d.h) * 3_600_000);
      break;
    case 'dev-slots':
      s.queueSlots = Math.min(3, s.queueSlots + 1);
      break;
    case 'dev-cash':
      s.credits += 10_000;
      break;
    case 'dev-reset':
      if (armed('dev-reset', 'Tap Reset save again to wipe this game')) {
        resetGame();
        showIntro();
      }
      break;
    case 'goto-mission':
      ui.cityTab = 'mission';
      goToGoal({ title: '', detail: '', progress: null, route: 'city', cityTab: 'mission', go: '' });
      break;
    case 'dev-ship': {
      if (!ui.preview) break;
      // Jump to the ship: oil chain done, hangar and depot open, skills and materials for a Basic ship and fuel.
      s.oil = { step: 5, sales: 25_000, token: false, hangar: true, oilDepot: true };
      s.xp.mining = Math.max(s.xp.mining, 300_000);
      s.xp.refining = Math.max(s.xp.refining, 200_000);
      s.xp.crafting = Math.max(s.xp.crafting, 200_000);
      s.credits += 50_000;
      addItem(s.inventory, 'steel', 40, 60);
      addItem(s.inventory, 'bronze', 30, 60);
      addItem(s.inventory, 'polishedGem', 45, 6);
      addItem(s.inventory, 'fuel', 20, 600);
      ui.route = 'hangar';
      toast('Dev: jumped to the ship test. Build the six launch parts, then launch.');
      break;
    }
    case 'dev-away':
      applyAway(Number(d.h) * 3_600_000);
      showReturnScreen();
      break;
    default:
      return;
  }
  save();
  render();
}

function onInput(e: Event): void {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  const d = el.dataset;
  if (d.act === 'price') {
    setWarePrice(store.state, d.item!, Number(el.value) / 100);
    // Update the numbers next to the slider without rebuilding (keeps the drag alive).
    // Re-render when the drag ends ('change'), not on every move, so the slider stays grabbed.
    if (e.type === 'change') render();
    save();
  } else if (d.act === 'amount') {
    ui.amounts[d.item!] = Number(el.value);
  } else if (d.act === 'step-dur') {
    if (e.type !== 'change') return;
    const h = el.value === '' ? null : Number(el.value);
    const err = setStepDuration(store.state, Number(d.i), h == null ? null : h * 3_600_000);
    if (err) toast(err);
    save();
    render();
  } else if (d.act === 'import-text') {
    ui.importText = el.value;
  } else if (d.act === 'set-notify') {
    const on = (el as HTMLInputElement).checked;
    store.settings.notify = on;
    save();
    if (on && typeof Notification !== 'undefined' && Notification.permission === 'default')
      void Notification.requestPermission().then((p) => {
        if (p !== 'granted') {
          store.settings.notify = false;
          toast('Notifications are blocked in this browser');
          render();
        }
      });
  } else if (d.act === 'set-tips' || d.act === 'set-sound') {
    store.settings[d.act === 'set-tips' ? 'tips' : 'sound'] = (el as HTMLInputElement).checked;
    save();
  }
}

export function start(container: HTMLElement): void {
  root = container;
  const params = new URLSearchParams(location.search);
  // The private preview build sets __DEEPCORE_DEV__; only it gets save-rewriting shortcuts like Skip to ship test.
  ui.preview = (window as { __DEEPCORE_DEV__?: boolean }).__DEEPCORE_DEV__ === true;
  ui.dev = import.meta.env.DEV || params.get('dev') === '1' || ui.preview;
  load();
  render();
  showReturnScreen();
  if (!store.settings.introSeen && freshGame()) showIntro();
  document.addEventListener('click', onClick);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onInput);
  root.addEventListener('pointerdown', () => (interacting = true));
  window.addEventListener('pointerup', () => setTimeout(() => (interacting = false), 100));
  window.addEventListener('beforeunload', () => save());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save();
  });

  let last = Date.now();
  let sinceRender = 0;
  let hadQueue = store.state.queue.length > 0;
  const loop = () => {
    // Wall-clock time, so a background tab catches up when it wakes. Gaps over
    // a minute count as time away, with the offline cap.
    const now = Date.now();
    const dt = Math.max(0, now - last);
    last = now;
    let notable: boolean;
    if (dt > 60_000) {
      applyAway(dt);
      showReturnScreen();
      notable = true;
    } else notable = tick(dt);
    // D30: achievements get a toast; an empty queue in a background tab gets a notification.
    const earned = store.earned.splice(0);
    if (earned.length) toast(earned.length > 1 ? `${earned.length} achievements earned! See Records.` : `Achievement: ${earned[0]}!`);
    const queued = store.state.queue.length;
    if (hadQueue && queued === 0 && document.hidden) notifyQueueEmpty();
    hadQueue = queued > 0;
    if (store.prestigeJustAwarded) {
      store.prestigeJustAwarded = false;
      toast('Deepcore Colony awards you a government vessel and a work robot! Check the hangar.');
    }
    sinceRender += dt;
    const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLSelectElement || document.activeElement instanceof HTMLTextAreaElement;
    if ((notable || sinceRender > 1000) && !interacting && !typing) {
      sinceRender = 0;
      render();
      save();
    } else updateLive();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
