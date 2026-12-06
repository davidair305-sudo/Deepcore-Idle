import { describe, expect, it } from 'vitest';
import { enqueue, startAction } from './actions';
import { addItem, countItem } from './inventory';
import { moveStep, projectQueue, setStepDuration } from './projection';
import { newGame } from './state';
import { xpForLevel } from './xp';

const HOUR = 3_600_000;
const MIN = 60_000;

describe('queue projection', () => {
  it('forecasts a mine → refine plan without touching the real game', () => {
    const s = newGame();
    s.queueSlots = 3;
    s.xp.mining = xpForLevel(5);
    enqueue(s, { kind: 'mine', target: 'copper', durationMs: HOUR });
    enqueue(s, { kind: 'mine', target: 'tin', durationMs: HOUR });
    enqueue(s, { kind: 'refine', target: 'bronze' });
    const before = structuredClone(s);
    const p = projectQueue(s);
    expect(s).toEqual(before);
    const [cu, sn, br] = p.steps;
    expect(cu).toMatchObject({ startMs: 0, end: 'timeLimit' });
    expect(cu!.endMs).toBeCloseTo(HOUR, -5);
    expect(cu!.output!.count).toBeGreaterThan(400);
    expect(sn!.startMs).toBeCloseTo(HOUR, -5);
    expect(br).toMatchObject({ end: 'outOfInputs' });
    expect(br!.output!.count).toBeGreaterThan(300);
    expect(['copper', 'tin']).toContain(br!.shortInput);
    expect(br!.used.copper).toBe(br!.output!.count);
    expect(p.idleAtMs).toBe(br!.endMs);
  });

  it('marks a step that runs past the horizon and steps it never reaches', () => {
    const s = newGame();
    startAction(s, { kind: 'mine', target: 'copper' });
    const p = projectQueue(s, 2 * HOUR);
    expect(p.steps[0]).toMatchObject({ end: 'stillRunning', endMs: null });
    expect(p.idleAtMs).toBeNull();
  });

  it('flags a step that is blocked before it starts', () => {
    const s = newGame();
    s.queueSlots = 2;
    enqueue(s, { kind: 'mine', target: 'copper', durationMs: 10 * MIN });
    enqueue(s, { kind: 'craft', target: 'steelPlating' });
    const p = projectQueue(s);
    expect(p.steps[1]).toMatchObject({ end: 'blocked', reason: 'Needs Crafting 10' });
  });

  it('reports average output quality', () => {
    const s = newGame();
    addItem(s.inventory, 'copper', 30, 50);
    addItem(s.inventory, 'tin', 30, 50);
    startAction(s, { kind: 'refine', target: 'bronze' });
    const q = projectQueue(s).steps[0]!.output!.quality!;
    expect(q).toBeGreaterThan(20);
    expect(q).toBeLessThanOrEqual(35);
    expect(countItem(s.inventory, 'bronze')).toBe(0);
  });
});

describe('editing the queue', () => {
  it('changes a step’s time limit, but never leaves an untimed mining step in front', () => {
    const s = newGame();
    s.queueSlots = 2;
    enqueue(s, { kind: 'mine', target: 'copper', durationMs: HOUR });
    enqueue(s, { kind: 'mine', target: 'copper' });
    expect(setStepDuration(s, 0, 2 * HOUR)).toBeNull();
    expect(s.queue[0]!.durationMs).toBe(2 * HOUR);
    expect(setStepDuration(s, 0, null)).toMatch(/needs a time limit/);
    expect(s.queue[0]!.durationMs).toBe(2 * HOUR);
    expect(setStepDuration(s, 1, 30 * MIN)).toBeNull();
  });

  it('reorders steps and restarts the running one', () => {
    const s = newGame();
    s.queueSlots = 2;
    s.xp.mining = xpForLevel(5);
    enqueue(s, { kind: 'mine', target: 'copper', durationMs: HOUR });
    enqueue(s, { kind: 'mine', target: 'tin', durationMs: HOUR });
    s.progressMs = 1500;
    expect(moveStep(s, 1, -1)).toBeNull();
    expect(s.queue.map((q) => q.target)).toEqual(['tin', 'copper']);
    expect(s.progressMs).toBe(0);
    expect(moveStep(s, 0, -1)).toBe('Can’t move that way');
    // An untimed mining step can't move in front of another step.
    setStepDuration(s, 1, null);
    expect(moveStep(s, 1, -1)).toMatch(/needs a time limit/);
  });
});
