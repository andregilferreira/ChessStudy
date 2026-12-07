import { describe, expect, it } from 'vitest';
import { chessGame } from '../../content/chess';
import { addDays, streak, weekStartOf } from './dates';
import { capShares, completionRate, enabledTypeIds, findWeakThemes, generateWeeklyPlan, shouldRegenerate, type PlanInput } from './planGenerator';

const base: PlanInput = {
  game: chessGame,
  levelId: 'novice',
  minutesPerDay: 30,
  weekStart: '2026-11-30',
  themeStats: {},
  dueReviews: 0,
  repertoireCards: 0,
  studiedConcepts: [],
  completionLastWeek: null,
  now: 0,
};

const dayTotal = (d: { tasks: { minutes: number }[] }) => d.tasks.reduce((a, t) => a + t.minutes, 0);

describe('generateWeeklyPlan', () => {
  it('creates seven days that each match the daily target', () => {
    const plan = generateWeeklyPlan(base);
    expect(plan.days).toHaveLength(7);
    expect(plan.days[0].date).toBe('2026-11-30');
    expect(plan.days[6].date).toBe('2026-12-06');
    for (const d of plan.days) expect(dayTotal(d)).toBe(30);
  });

  it('handles every level and a range of daily budgets', () => {
    for (const level of chessGame.levels) {
      for (const minutes of [15, 20, 45, 60, 120]) {
        const plan = generateWeeklyPlan({ ...base, levelId: level.id, minutesPerDay: minutes });
        for (const d of plan.days) expect(dayTotal(d), `${level.id} ${minutes}`).toBe(minutes);
      }
    }
  });

  it('never schedules content types that are not built yet', () => {
    const enabled = new Set(chessGame.contentTypes.filter((t) => t.enabled).map((t) => t.id));
    const plan = generateWeeklyPlan(base);
    for (const t of plan.days.flatMap((d) => d.tasks)) expect(enabled.has(t.type)).toBe(true);
  });

  it('respects per-type caps', () => {
    const plan = generateWeeklyPlan({ ...base, levelId: 'beginner', minutesPerDay: 60 });
    const total = plan.allocations.reduce((a, x) => a + x.minutes, 0);
    const tactics = plan.allocations.find((a) => a.type === 'tactics')!.minutes;
    // Cap is 55%; day balancing may shift a few minutes.
    expect(tactics / total).toBeLessThanOrEqual(0.62);
  });

  it('finds weak themes and gives them dedicated tasks', () => {
    const themeStats = {
      fork: { rating: 1400, attempts: 20 },
      pin: { rating: 1050, attempts: 20 },
      skewer: { rating: 1350, attempts: 20 },
      discoveredAttack: { rating: 1380, attempts: 20 },
      doubleCheck: { rating: 1420, attempts: 20 },
    };
    const plan = generateWeeklyPlan({ ...base, themeStats });
    expect(plan.basis.weakThemes).toEqual(['pin']);
    const weakTasks = plan.days.flatMap((d) => d.tasks).filter((t) => t.focusIds.includes('pin') && t.title.startsWith('Weak'));
    expect(weakTasks.length).toBe(7);
  });

  it('gives more opening time when reviews are due', () => {
    const quiet = generateWeeklyPlan({ ...base, repertoireCards: 50 });
    const busy = generateWeeklyPlan({ ...base, repertoireCards: 50, dueReviews: 40 });
    const open = (p: typeof quiet) => p.allocations.find((a) => a.type === 'openings')!.minutes;
    expect(open(busy)).toBeGreaterThan(open(quiet));
    expect(busy.days[0].tasks.find((t) => t.type === 'openings')!.title).toBe('Review repertoire');
  });

  it('asks to build a repertoire when there is none', () => {
    const plan = generateWeeklyPlan(base);
    expect(plan.days[0].tasks.find((t) => t.type === 'openings')!.title).toBe('Build your repertoire');
  });

  it('lowers the load after a poorly completed week', () => {
    const plan = generateWeeklyPlan({ ...base, completionLastWeek: 0.3 });
    expect(dayTotal(plan.days[0])).toBe(25);
    expect(plan.basis.notes.join(' ')).toMatch(/30%/);
  });

  it('schedules unstudied concepts first, then reduces strategy time', () => {
    const fresh = generateWeeklyPlan(base);
    const strategyTasks = fresh.days.flatMap((d) => d.tasks).filter((t) => t.type === 'strategy');
    expect(strategyTasks.length).toBeGreaterThan(0);
    const all = chessGame.concepts.filter((c) => c.levelId === 'novice').map((c) => c.id);
    const done = generateWeeklyPlan({ ...base, studiedConcepts: all });
    const s = (p: typeof fresh) => p.allocations.find((a) => a.type === 'strategy')?.minutes ?? 0;
    expect(s(done)).toBeLessThan(s(fresh));
  });

  it('schedules unmastered endgames of the level, each linking to its drill', () => {
    const plan = generateWeeklyPlan({ ...base, masteredEndgames: ['opposition'] });
    const tasks = plan.days.flatMap((d) => d.tasks).filter((t) => t.type === 'endgames');
    expect(tasks.length).toBeGreaterThan(0);
    const novice = ['opposition', 'kpk-rule-of-square', 'kpk-key-squares', 'krk'];
    for (const t of tasks) {
      expect(t.focusIds).toHaveLength(1);
      expect(novice).toContain(t.focusIds[0]);
      expect(t.focusIds[0]).not.toBe('opposition');
      expect(t.route).toBe(`/endgames/${t.focusIds[0]}`);
    }
  });

  it('cuts endgame time once every endgame of the level is mastered', () => {
    const minutes = (p: ReturnType<typeof generateWeeklyPlan>) => p.allocations.find((a) => a.type === 'endgames')?.minutes ?? 0;
    const all = ['opposition', 'kpk-rule-of-square', 'kpk-key-squares', 'krk'];
    const fresh = generateWeeklyPlan(base);
    const done = generateWeeklyPlan({ ...base, masteredEndgames: all, dueEndgames: ['krk'] });
    expect(minutes(done)).toBeLessThan(minutes(fresh));
    expect(done.basis.notes.join(' ')).toMatch(/mastered/);
    const reviews = done.days.flatMap((d) => d.tasks).filter((t) => t.type === 'endgames');
    for (const t of reviews) expect(t.focusIds).toEqual(['krk']);
  });

  it('does not mutate the curriculum', () => {
    const before = JSON.stringify(chessGame.curricula);
    generateWeeklyPlan({ ...base, themeStats: { fork: { rating: 900, attempts: 10 } } });
    expect(JSON.stringify(chessGame.curricula)).toBe(before);
  });
});

describe('helpers', () => {
  it('needs at least two measured themes to call one weak', () => {
    expect(findWeakThemes(['fork'], { fork: { rating: 500, attempts: 10 } })).toEqual([]);
    expect(findWeakThemes(['fork', 'pin'], { fork: { rating: 1500, attempts: 10 }, pin: { rating: 1500, attempts: 10 } })).toEqual([]);
  });

  it('ignores themes with too few attempts', () => {
    const stats = { fork: { rating: 1500, attempts: 10 }, pin: { rating: 800, attempts: 2 }, skewer: { rating: 1500, attempts: 10 } };
    expect(findWeakThemes(['fork', 'pin', 'skewer'], stats)).toEqual([]);
  });

  it('caps shares and redistributes the excess', () => {
    const out = capShares(
      new Map([
        ['tactics', 8],
        ['openings', 1],
        ['strategy', 1],
      ]),
      new Map([
        ['tactics', 0.5],
        ['openings', 0.4],
        ['strategy', 0.4],
      ]),
    );
    expect(out.get('tactics')).toBeCloseTo(0.5);
    expect(out.get('openings')! + out.get('strategy')!).toBeCloseTo(0.5);
  });

  it('computes completion and regeneration', () => {
    const plan = generateWeeklyPlan(base);
    const ids = plan.days[0].tasks.map((t) => t.id);
    const all = plan.days.flatMap((d) => d.tasks).length;
    expect(completionRate(plan, new Set(ids))).toBeCloseTo(ids.length / all);
    expect(shouldRegenerate(plan, plan.weekStart, 'novice')).toBe(false);
    expect(shouldRegenerate(plan, addDays(plan.weekStart, 7), 'novice')).toBe(true);
    expect(shouldRegenerate(plan, plan.weekStart, 'intermediate')).toBe(true);
    expect(shouldRegenerate(undefined, plan.weekStart, 'novice')).toBe(true);
    // A newly enabled feature regenerates the current week's plan.
    expect(shouldRegenerate(plan, plan.weekStart, 'novice', enabledTypeIds(chessGame))).toBe(false);
    expect(shouldRegenerate({ ...plan, enabledTypes: ['tactics'] }, plan.weekStart, 'novice', enabledTypeIds(chessGame))).toBe(true);
  });

  it('finds the Monday of a week and counts streaks', () => {
    expect(weekStartOf(new Date(2026, 11, 3))).toBe('2026-11-30'); // Thursday
    expect(weekStartOf(new Date(2026, 10, 30))).toBe('2026-11-30'); // Monday
    expect(weekStartOf(new Date(2026, 11, 6))).toBe('2026-11-30'); // Sunday
    const days = new Set(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(streak(days, '2026-12-03')).toBe(3);
    expect(streak(days, '2026-12-04')).toBe(3);
    expect(streak(days, '2026-12-05')).toBe(0);
  });
});
