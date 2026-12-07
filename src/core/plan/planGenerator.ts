import type { ContentTypeId, CurriculumItem, GameDefinition } from '../../content/schema';
import { addDays } from './dates';
import type { Allocation, DayPlan, PlanTask, WeeklyPlan } from './types';

export interface ThemeStat {
  rating: number;
  attempts: number;
}

export interface PlanInput {
  game: Pick<GameDefinition, 'contentTypes' | 'curricula' | 'themes' | 'concepts' | 'openings'> & Partial<Pick<GameDefinition, 'endgames'>>;
  levelId: string;
  minutesPerDay: number;
  /** Monday, YYYY-MM-DD. */
  weekStart: string;
  themeStats: Record<string, ThemeStat>;
  /** Repertoire cards due now. */
  dueReviews: number;
  /** Total repertoire cards (0 = no repertoire yet). */
  repertoireCards: number;
  studiedConcepts: string[];
  /** Endgame ids already mastered. */
  masteredEndgames?: string[];
  /** Endgame ids with a position due for review. */
  dueEndgames?: string[];
  /** Games the user has imported. */
  importedGames?: number;
  /** Share of last week's planned tasks completed (null = no previous plan). */
  completionLastWeek: number | null;
  now: number;
}

/** Attempts needed before a theme rating counts as measured. */
export const MIN_ATTEMPTS = 5;
const DAILY_TYPES: ContentTypeId[] = ['tactics', 'openings'];
const round5 = (x: number) => Math.max(0, Math.round(x / 5) * 5);
/** Day `d`'s share of `weekly` minutes in 5-minute steps, carrying remainders across days (at least 5). */
const dayShare = (weekly: number, d: number) => Math.max(5, round5((weekly * (d + 1)) / 7) - round5((weekly * d) / 7));

/**
 * Weak themes: measured themes of this level whose rating is clearly below the
 * median of the level's measured themes. Weakest first, at most `max`.
 */
export function findWeakThemes(themeIds: string[], stats: Record<string, ThemeStat>, max = 3): string[] {
  const measured = themeIds
    .filter((t) => (stats[t]?.attempts ?? 0) >= MIN_ATTEMPTS)
    .map((t) => ({ t, r: stats[t].rating }))
    .sort((a, b) => a.r - b.r);
  if (measured.length < 2) return [];
  const mid = measured[Math.floor(measured.length / 2)].r;
  const quartile = Math.max(1, Math.ceil(measured.length / 4));
  return measured
    .slice(0, Math.max(quartile, max))
    .filter((x) => x.r < mid - 30)
    .slice(0, max)
    .map((x) => x.t);
}

/** Normalize shares and enforce per-type caps, handing the excess to uncapped types. */
export function capShares(shares: Map<ContentTypeId, number>, caps: Map<ContentTypeId, number>): Map<ContentTypeId, number> {
  const out = new Map(shares);
  const total = [...out.values()].reduce((a, b) => a + b, 0) || 1;
  for (const [k, v] of out) out.set(k, v / total);
  for (let iter = 0; iter < 10; iter++) {
    let excess = 0;
    const free: ContentTypeId[] = [];
    for (const [k, v] of out) {
      const cap = caps.get(k) ?? 1;
      if (v > cap + 1e-9) {
        excess += v - cap;
        out.set(k, cap);
      } else if (v < cap - 1e-9) free.push(k);
    }
    if (excess < 1e-9 || free.length === 0) break;
    const freeTotal = free.reduce((a, k) => a + out.get(k)!, 0) || free.length;
    for (const k of free) out.set(k, out.get(k)! + excess * ((out.get(k)! || 1) / freeTotal));
  }
  return out;
}

export function generateWeeklyPlan(input: PlanInput): WeeklyPlan {
  const { game, levelId } = input;
  const curriculum = game.curricula.find((c) => c.levelId === levelId);
  if (!curriculum) throw new Error(`No curriculum for level ${levelId}`);
  const typeDefs = new Map(game.contentTypes.map((t) => [t.id, t]));
  const items = curriculum.items.filter((i) => typeDefs.get(i.type)?.enabled);
  const notes: string[] = [];

  // 1. Adapt daily load to last week's completion.
  let daily = input.minutesPerDay;
  if (input.completionLastWeek !== null && input.completionLastWeek < 0.5) {
    daily = Math.max(10, round5(input.minutesPerDay * 0.8));
    notes.push(
      `Last week ${Math.round(input.completionLastWeek * 100)}% of tasks were done, so this week asks for ${daily} min/day instead of ${input.minutesPerDay} to rebuild the habit.`,
    );
  }

  // 2. Base shares from curriculum weights.
  const shares = new Map<ContentTypeId, number>();
  for (const i of items) shares.set(i.type, (shares.get(i.type) ?? 0) + i.weight);

  const levelConcepts = game.concepts.filter((c) => c.levelId === levelId).map((c) => c.id);
  const unstudied = levelConcepts.filter((c) => !input.studiedConcepts.includes(c));
  if (shares.has('strategy') && unstudied.length === 0) {
    shares.set('strategy', shares.get('strategy')! * 0.3);
    notes.push('All strategy concepts for this level are studied, so strategy time is reduced to review.');
  }
  const levelEndgames = [...new Set(items.filter((i) => i.type === 'endgames').flatMap((i) => i.targets.endgameIds ?? []))];
  const mastered = new Set(input.masteredEndgames ?? []);
  const dueEndgames = new Set(input.dueEndgames ?? []);
  // Unmastered first, then mastered ones due for review.
  const endgameQueue = [...levelEndgames.filter((e) => !mastered.has(e)), ...levelEndgames.filter((e) => mastered.has(e) && dueEndgames.has(e))];
  if (shares.has('endgames') && levelEndgames.length && levelEndgames.every((e) => mastered.has(e))) {
    shares.set('endgames', shares.get('endgames')! * (dueEndgames.size ? 0.4 : 0.15));
    notes.push('All endgames for this level are mastered, so endgame time is reduced to review.');
  }
  if (shares.has('openings') && input.dueReviews > 0) {
    const boost = 1 + Math.min(1, input.dueReviews / 40);
    shares.set('openings', shares.get('openings')! * boost);
    notes.push(`${input.dueReviews} repertoire moves are due, so opening review gets more time.`);
  }

  const caps = new Map(game.contentTypes.map((t) => [t.id, t.maxShare]));
  const capped = capShares(shares, caps);

  // 3. Weak themes.
  const tacticsItems = items.filter((i) => i.type === 'tactics');
  const levelThemes = [...new Set(tacticsItems.flatMap((i) => i.targets.themeIds ?? []))];
  const weakThemes = findWeakThemes(levelThemes, input.themeStats);
  const label = (id: string) => game.themes.find((t) => t.id === id)?.label ?? id;
  if (weakThemes.length) notes.push(`Extra practice on your weakest themes: ${weakThemes.map(label).join(', ')}.`);
  const unmeasured = levelThemes.filter((t) => (input.themeStats[t]?.attempts ?? 0) < MIN_ATTEMPTS);

  // 4. Weekly allocations.
  const weekly = daily * 7;
  const allocations: Allocation[] = [...capped.entries()]
    .filter(([, s]) => s > 0)
    .map(([type, s]) => ({
      type,
      minutes: round5(weekly * s),
      focusIds: type === 'tactics' ? weakThemes : [],
    }));

  // 5. Daily schedule.
  const days: DayPlan[] = Array.from({ length: 7 }, (_, d) => ({ date: addDays(input.weekStart, d), tasks: [] }));
  const minutesOf = (t: ContentTypeId) => allocations.find((a) => a.type === t)?.minutes ?? 0;
  const route = (t: ContentTypeId) => typeDefs.get(t)?.route ?? '/';

  // Spread spare weak-theme share between 20% and 40% of tactics time, more when the gap is large.
  const spread =
    weakThemes.length > 0
      ? Math.max(...levelThemes.map((t) => input.themeStats[t]?.rating ?? -Infinity).filter(Number.isFinite)) -
        input.themeStats[weakThemes[0]].rating
      : 0;
  const weakShare = weakThemes.length ? Math.min(0.4, 0.2 + spread / 1000) : 0;

  days.forEach((day, d) => {
    const tasks: PlanTask[] = [];
    const id = (type: string, n = 0) => `${day.date}:${type}:${n}`;

    if (minutesOf('openings') > 0) {
      const m = dayShare(minutesOf('openings'), d);
      tasks.push(
        input.repertoireCards > 0
          ? { id: id('openings'), type: 'openings', title: 'Review repertoire', detail: 'Clear the moves that are due.', minutes: m, focusIds: [], route: route('openings') }
          : {
              id: id('openings'),
              type: 'openings',
              title: 'Build your repertoire',
              detail: 'Add a starter opening or import a PGN, then drill it.',
              minutes: m,
              focusIds: items.find((i) => i.type === 'openings')?.targets.openingIds ?? [],
              route: route('openings'),
            },
      );
    }

    if (minutesOf('tactics') > 0) {
      const total = dayShare(minutesOf('tactics'), d);
      const weakMin = weakThemes.length && total >= 10 ? Math.max(5, round5(total * weakShare)) : 0;
      // On short days, alternate: weak themes on even days, curriculum rotation on odd days.
      const weakOnly = weakThemes.length > 0 && total < 10 && d % 2 === 0;
      if (weakMin > 0 || weakOnly) {
        tasks.push({
          id: id('tactics', 1),
          type: 'tactics',
          title: `Weak themes: ${weakThemes.map(label).join(', ')}`,
          minutes: weakOnly ? total : weakMin,
          focusIds: weakThemes,
          route: `${route('tactics')}?themes=${weakThemes.join(',')}`,
        });
      }
      if (!weakOnly) {
        const item: CurriculumItem | undefined = tacticsItems[d % Math.max(1, tacticsItems.length)];
        // Prefer themes not yet measured so every theme gets a rating early on.
        const focus = [...(item?.targets.themeIds ?? [])].sort((a, b) => Number(unmeasured.includes(b)) - Number(unmeasured.includes(a)));
        tasks.push({
          id: id('tactics', 0),
          type: 'tactics',
          title: item?.title ?? 'Tactics',
          detail: focus.map(label).join(', '),
          minutes: total - weakMin,
          focusIds: focus,
          route: `${route('tactics')}?themes=${focus.join(',')}`,
        });
      }
    }
    day.tasks = tasks;
  });

  // Non-daily types: sessions of at least 10 minutes on the lightest days.
  for (const a of allocations) {
    if (DAILY_TYPES.includes(a.type) || a.minutes === 0) continue;
    const sessions = Math.max(1, Math.min(7, Math.floor(a.minutes / 10)));
    const per = Math.max(5, round5(a.minutes / sessions));
    let conceptCursor = 0;
    let endgameCursor = 0;
    for (let s = 0; s < sessions; s++) {
      const day = [...days].sort((x, y) => sum(x) - sum(y) || x.date.localeCompare(y.date))[0];
      let task: PlanTask;
      if (a.type === 'strategy') {
        const pool = unstudied.length ? unstudied : levelConcepts;
        const concept = pool[conceptCursor++ % Math.max(1, pool.length)];
        const def = game.concepts.find((c) => c.id === concept);
        task = {
          id: `${day.date}:strategy:${s}`,
          type: 'strategy',
          title: def ? `Study: ${def.title}` : 'Strategy review',
          detail: unstudied.length ? undefined : 'Review',
          minutes: per,
          focusIds: concept ? [concept] : [],
          route: route('strategy'),
        };
      } else if (a.type === 'endgames' && levelEndgames.length) {
        const pool = endgameQueue.length ? endgameQueue : levelEndgames;
        const eg = pool[endgameCursor++ % pool.length];
        const def = game.endgames?.find((e) => e.id === eg);
        task = {
          id: `${day.date}:endgames:${s}`,
          type: 'endgames',
          title: `Endgame: ${def?.title ?? eg}`,
          detail: mastered.has(eg) ? 'Review' : undefined,
          minutes: per,
          focusIds: [eg],
          route: `${route('endgames')}/${eg}`,
        };
      } else if (a.type === 'myGames') {
        task = {
          id: `${day.date}:myGames:${s}`,
          type: 'myGames',
          title: (input.importedGames ?? 0) > 0 ? 'Review your own games' : 'Import a game you played',
          detail:
            (input.importedGames ?? 0) > 0
              ? 'Replay the mistakes that are due, then import your latest game.'
              : 'Paste a recent game; Stockfish finds your mistakes and turns them into puzzles.',
          minutes: per,
          focusIds: [],
          route: route('myGames'),
        };
      } else {
        const item = items.find((i) => i.type === a.type);
        task = { id: `${day.date}:${a.type}:${s}`, type: a.type, title: item?.title ?? a.type, minutes: per, focusIds: [], route: route(a.type) };
      }
      day.tasks.push(task);
    }
  }

  // Balance each day to the daily target by adjusting the main tactics task (then any task) in 5-minute steps.
  for (const day of days) {
    let diff = daily - sum(day);
    const adjustable = [...day.tasks].sort((a, b) => Number(b.type === 'tactics') - Number(a.type === 'tactics') || b.minutes - a.minutes);
    for (const t of adjustable) {
      if (diff === 0) break;
      const change = diff > 0 ? diff : Math.max(diff, 5 - t.minutes);
      t.minutes += change;
      diff -= change;
    }
    day.tasks = day.tasks.filter((t) => t.minutes > 0);
  }

  // Keep allocations consistent with the final schedule.
  for (const a of allocations) a.minutes = days.reduce((acc, d) => acc + d.tasks.filter((t) => t.type === a.type).reduce((x, t) => x + t.minutes, 0), 0);

  return {
    weekStart: input.weekStart,
    levelId,
    allocations: allocations.filter((a) => a.minutes > 0),
    days,
    generatedAt: input.now,
    enabledTypes: enabledTypeIds(game),
    basis: { weakThemes, dueReviews: input.dueReviews, completionLastWeek: input.completionLastWeek, notes },
  };
}

function sum(day: DayPlan): number {
  return day.tasks.reduce((a, t) => a + t.minutes, 0);
}

/** Share of a plan's tasks completed, given the set of done task ids. */
export function completionRate(plan: WeeklyPlan, done: Set<string>): number {
  const all = plan.days.flatMap((d) => d.tasks);
  return all.length ? all.filter((t) => done.has(t.id)).length / all.length : 0;
}

/** The plan should be rebuilt when the week changed or the level no longer matches. */
export function enabledTypeIds(game: Pick<GameDefinition, 'contentTypes'>): string[] {
  return game.contentTypes.filter((t) => t.enabled).map((t) => t.id);
}

export function shouldRegenerate(plan: WeeklyPlan | undefined, weekStart: string, levelId: string, enabledTypes?: string[]): boolean {
  if (!plan || plan.weekStart !== weekStart || plan.levelId !== levelId) return true;
  return !!enabledTypes && (plan.enabledTypes ?? []).join(',') !== enabledTypes.join(',');
}
