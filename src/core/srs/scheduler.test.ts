import { describe, expect, it } from 'vitest';
import { createFsrsScheduler, createSm2Scheduler, dueCards, gradeAnswer, maturity, pullLineForward } from './index';
import type { Scheduler, SrsState } from './types';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);

/** Review with `grade` each time the card comes due, returning the interval (days) after each review. */
function intervals(s: Scheduler, grades: Parameters<Scheduler['review']>[1][]): number[] {
  let state = s.newState(T0);
  let now = T0;
  const out: number[] = [];
  for (const g of grades) {
    state = s.review(state, g, now);
    out.push((state.due - now) / DAY);
    now = state.due;
  }
  return out;
}

describe.each([
  ['fsrs', createFsrsScheduler({ enableFuzz: false })],
  ['sm2', createSm2Scheduler()],
])('%s scheduler', (_name, scheduler) => {
  it('creates a new card due immediately', () => {
    const s = scheduler.newState(T0);
    expect(s.due).toBeLessThanOrEqual(T0);
    expect(s.reps).toBe(0);
    expect(s.phase).toBe(0);
  });

  it('grows intervals with repeated Good answers', () => {
    const iv = intervals(scheduler, ['good', 'good', 'good', 'good', 'good', 'good']);
    const last = iv.slice(-4);
    for (let i = 1; i < last.length; i++) expect(last[i]).toBeGreaterThan(last[i - 1]);
    expect(iv[iv.length - 1]).toBeGreaterThan(7);
  });

  it('resets to a short interval after Again on a mature card', () => {
    let state = scheduler.newState(T0);
    let now = T0;
    for (let i = 0; i < 6; i++) {
      state = scheduler.review(state, 'good', now);
      now = state.due;
    }
    const before = state;
    const after = scheduler.review(before, 'again', now);
    expect(after.due - now).toBeLessThan(DAY);
    expect(after.lapses).toBe(before.lapses + 1);
    expect(after.phase).toBe(3);
  });

  it('schedules Easy further out than Good, and Good further than Hard', () => {
    let state = scheduler.newState(T0);
    let now = T0;
    for (let i = 0; i < 3; i++) {
      state = scheduler.review(state, 'good', now);
      now = state.due;
    }
    const hard = scheduler.review(state, 'hard', now).due;
    const good = scheduler.review(state, 'good', now).due;
    const easy = scheduler.review(state, 'easy', now).due;
    expect(good).toBeGreaterThan(hard);
    expect(easy).toBeGreaterThan(good);
  });

  it('never returns a due date in the past', () => {
    const state = scheduler.newState(T0);
    for (const g of ['again', 'hard', 'good', 'easy'] as const) {
      expect(scheduler.review(state, g, T0 + 5000).due).toBeGreaterThanOrEqual(T0 + 5000);
    }
  });
});

function card(id: string, due: number, extra: Partial<SrsState> = {}) {
  return {
    id,
    srs: {
      due,
      stability: 0,
      difficulty: 5,
      reps: 0,
      lapses: 0,
      phase: 2 as const,
      scheduledDays: 0,
      learningSteps: 0,
      ...extra,
    },
  };
}

describe('queue helpers', () => {
  it('orders due cards most overdue first and excludes future cards', () => {
    const cards = [card('a', T0 - DAY), card('b', T0 + DAY), card('c', T0 - 3 * DAY), card('d', T0)];
    expect(dueCards(cards, T0).map((c) => c.id)).toEqual(['c', 'a', 'd']);
  });

  it('breaks due-date ties by fewer reps', () => {
    const cards = [card('a', T0, { reps: 5 }), card('b', T0, { reps: 1 })];
    expect(dueCards(cards, T0).map((c) => c.id)).toEqual(['b', 'a']);
  });

  it('pulls the remaining cards of a line forward after a mistake', () => {
    const line = [card('x', T0 + 10 * DAY), card('y', T0 - DAY), card('z', T0 + 40 * DAY)];
    const changed = pullLineForward(line, T0);
    expect(changed.map((c) => c.id)).toEqual(['x', 'z']);
    expect(changed.every((c) => c.srs.due === T0)).toBe(true);
    // The input is not mutated.
    expect(line[0].srs.due).toBe(T0 + 10 * DAY);
  });

  it('pulls a line forward to a delay when one is given', () => {
    const changed = pullLineForward([card('x', T0 + DAY)], T0, 10 * 60_000);
    expect(changed[0].srs.due).toBe(T0 + 10 * 60_000);
  });

  it('grades answers', () => {
    expect(gradeAnswer(false, 1000)).toBe('again');
    expect(gradeAnswer(true, 3000)).toBe('good');
    expect(gradeAnswer(true, 30_000)).toBe('hard');
  });

  it('measures maturity', () => {
    expect(maturity([])).toBe(0);
    expect(maturity([card('a', T0, { stability: 30 }), card('b', T0, { stability: 2 })])).toBe(0.5);
  });
});
