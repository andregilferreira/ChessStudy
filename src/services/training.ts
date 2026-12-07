import { chessGame, levelForRating } from '../content/chess';
import type { ContentTypeId, EndgameDef } from '../content/schema';
import { sessionGrade, type EndgameSession } from '../core/endgame/endgameSession';
import type { RepNode } from '../core/openings/repertoire';
import { lineThrough } from '../core/openings/repertoire';
import { dateKey, weekStartOf } from '../core/plan/dates';
import { completionRate, enabledTypeIds, generateWeeklyPlan, shouldRegenerate, type ThemeStat } from '../core/plan/planGenerator';
import { newRating, updateRating } from '../core/rating/glicko2';
import { createFsrsScheduler } from '../core/srs/fsrsScheduler';
import { pullLineForward } from '../core/srs/queue';
import type { Grade } from '../core/srs/types';
import type { PlanRecord, Profile, PuzzleRecord, SrsCard, ThemeRating } from '../data/models';
import type { Repos } from '../data/repositories/types';

export const GLOBAL = 'global';
/** Successful conversions in a row that mark an endgame mastered. */
export const ENDGAME_MASTERY = 3;
/** Puzzle ratings in the Lichess database have about this much uncertainty. */
const PUZZLE_RD = 80;

export const scheduler = createFsrsScheduler();
export const game = chessGame;

export function initialPuzzleRating(profile: Pick<Profile, 'currentRating'> | undefined): number {
  return Math.min(2500, Math.max(600, profile?.currentRating ?? 1200));
}

export function createTraining(repos: Repos, now: () => number = Date.now) {
  return {
    /** Update the global and per-theme ratings after a puzzle, and log the attempt. */
    async recordPuzzle(p: PuzzleRecord, solved: boolean, timeMs: number, mode: 'tactics' | 'rush' | 'blindfold' = 'tactics') {
      const t = now();
      const profile = await repos.profile.get();
      const start = initialPuzzleRating(profile);
      const opp = { rating: p.rating, rd: PUZZLE_RD };
      const score = solved ? 1 : 0;
      const globalPrev = await repos.ratings.get(GLOBAL);
      const globalNext = updateRating(globalPrev ?? newRating(start), opp, score);
      await repos.ratings.update(GLOBAL, globalNext, solved, t);
      const themeChanges: { themeId: string; before: number; after: number }[] = [];
      for (const themeId of p.themes) {
        if (!game.themes.some((x) => x.id === themeId)) continue;
        const prev = await repos.ratings.get(themeId);
        const next = updateRating(prev ?? newRating(globalPrev?.rating ?? start), opp, score);
        await repos.ratings.update(themeId, next, solved, t);
        themeChanges.push({ themeId, before: prev?.rating ?? start, after: next.rating });
      }
      await repos.puzzles.recordAttempt({
        puzzleId: p.id,
        ts: t,
        solved,
        timeMs,
        mode,
        ratingBefore: globalPrev?.rating ?? start,
        ratingAfter: globalNext.rating,
      });
      const day = dateKey(t);
      await repos.activity.countPuzzle(day, solved);
      await repos.activity.addMinutes(day, 'tactics', Math.min(timeMs, 5 * 60_000) / 60_000);
      return { before: globalPrev?.rating ?? start, after: globalNext.rating, themeChanges };
    },

    /**
     * Grade one repertoire move. A mistake grades the card Again and brings
     * the rest of the line forward so it is drilled again this session.
     */
    async reviewMove(card: SrsCard, grade: Grade, elapsedMs: number, line: RepNode[], lineCards: SrsCard[]) {
      const t = now();
      const updated: SrsCard = { ...card, srs: scheduler.review(card.srs, grade, t) };
      const changes: SrsCard[] = [updated];
      if (grade === 'again') {
        const idx = line.findIndex((n) => n.id === card.refId);
        const rest = new Set(line.slice(idx + 1).map((n) => n.id));
        changes.push(...pullLineForward(lineCards.filter((c) => rest.has(c.refId) && c.id !== card.id), t));
      }
      await repos.srs.put(changes);
      await repos.srs.logReview(card.id, grade, elapsedMs, t);
      const day = dateKey(t);
      await repos.activity.countReview(day);
      await repos.activity.addMinutes(day, 'openings', Math.min(elapsedMs, 60_000) / 60_000);
      return updated;
    },

    /** The next line to drill in a repertoire, or null if nothing is due. */
    async nextLine(repertoireId: string) {
      const t = now();
      const [nodes, cards] = await Promise.all([repos.repertoires.nodes(repertoireId), repos.srs.byGroup(repertoireId)]);
      const byRef = new Map(cards.map((c) => [c.refId, c]));
      const due = cards.filter((c) => c.srs.due <= t).sort((a, b) => a.srs.due - b.srs.due);
      if (!due.length) return null;
      const line = lineThrough(nodes, due[0].refId, (id) => byRef.get(id)?.srs.due);
      return { line, cards: line.map((n) => byRef.get(n.id)).filter((c): c is SrsCard => !!c), target: due[0], dueCount: due.length };
    },

    /** One SRS card per starting position of an endgame, created on first use (due now). */
    async endgameCards(def: EndgameDef): Promise<SrsCard[]> {
      const t = now();
      const existing = await repos.srs.byGroup(def.id);
      const byRef = new Map(existing.filter((c) => c.kind === 'endgame').map((c) => [c.refId, c]));
      const missing: SrsCard[] = [];
      def.fens.forEach((_, i) => {
        const refId = `${def.id}:${i}`;
        if (!byRef.has(refId)) {
          const state = scheduler.newState(t);
          // Deterministic id: concurrent first calls write the same card instead of duplicates.
          const card: SrsCard = { id: `endgame:${refId}`, kind: 'endgame', refId, groupId: def.id, srs: state, due: state.due, updatedAt: t };
          missing.push(card);
          byRef.set(refId, card);
        }
      });
      if (missing.length) await repos.srs.put(missing);
      return def.fens.map((_, i) => byRef.get(`${def.id}:${i}`)!);
    },

    /** Index of the position to drill next: the most overdue, else the one due soonest. */
    async nextEndgamePosition(def: EndgameDef, exclude?: number): Promise<number> {
      const cards = await this.endgameCards(def);
      const order = cards.map((c, i) => ({ i, due: c.srs.due })).sort((a, b) => a.due - b.due || a.i - b.i);
      return (order.find((o) => o.i !== exclude) ?? order[0]).i;
    },

    /** Grade a finished drill, update progress, and log the time spent. */
    async recordEndgame(def: EndgameDef, index: number, session: EndgameSession, elapsedMs: number) {
      const t = now();
      const cards = await this.endgameCards(def);
      const card = cards[index];
      const grade = sessionGrade(session);
      const updated: SrsCard = { ...card, srs: scheduler.review(card.srs, grade, t) };
      await repos.srs.put([updated]);
      await repos.srs.logReview(card.id, grade, elapsedMs, t);
      const success = session.status === 'won';
      const progress = await repos.endgames.record(def.id, success, session.userMoves, t, ENDGAME_MASTERY);
      await repos.activity.addMinutes(dateKey(t), 'endgames', Math.min(elapsedMs, 15 * 60_000) / 60_000);
      return { grade, progress, card: updated };
    },

    /** The most overdue puzzle from the user's own games, with its game; null when none is due. */
    async nextPersonalPuzzle(exclude?: string) {
      const t = now();
      const due = (await repos.srs.byKind('personalPuzzle')).filter((c) => c.srs.due <= t).sort((a, b) => a.srs.due - b.srs.due);
      for (const card of due) {
        if (card.refId === exclude && due.length > 1) continue;
        const puzzle = await repos.puzzles.get(card.refId);
        if (!puzzle) continue;
        const gameRec = puzzle.origin ? await repos.games.get(puzzle.origin.gameId) : undefined;
        return { card, puzzle, game: gameRec, dueCount: due.length };
      }
      return null;
    },

    /** Grade a personal puzzle: failed → Again, solved with a hint → Hard, solved → Good. */
    async reviewPersonalPuzzle(card: SrsCard, outcome: 'solved' | 'hint' | 'failed', elapsedMs: number) {
      const t = now();
      const grade: Grade = outcome === 'failed' ? 'again' : outcome === 'hint' ? 'hard' : 'good';
      const updated: SrsCard = { ...card, srs: scheduler.review(card.srs, grade, t) };
      await repos.srs.put([updated]);
      await repos.srs.logReview(card.id, grade, elapsedMs, t);
      const rating = (await repos.ratings.get(GLOBAL))?.rating ?? 0;
      await repos.puzzles.recordAttempt({
        puzzleId: card.refId,
        ts: t,
        solved: outcome !== 'failed',
        timeMs: elapsedMs,
        mode: 'review',
        ratingBefore: rating,
        ratingAfter: rating,
      });
      const day = dateKey(t);
      await repos.activity.countReview(day);
      await repos.activity.addMinutes(day, 'myGames', Math.min(elapsedMs, 5 * 60_000) / 60_000);
      return { grade, card: updated };
    },

    async logMinutes(type: ContentTypeId, minutes: number) {
      if (minutes > 0) await repos.activity.addMinutes(dateKey(now()), type, minutes);
    },

    async themeStats(): Promise<Record<string, ThemeStat>> {
      const all: ThemeRating[] = await repos.ratings.all();
      return Object.fromEntries(all.map((r) => [r.themeId, { rating: r.rating, attempts: r.attempts }]));
    },

    /** Current week's plan, generating it if missing, outdated, or `force`d. */
    async ensurePlan(force = false): Promise<PlanRecord | undefined> {
      const profile = await repos.profile.get();
      if (!profile) return undefined;
      const t = now();
      const weekStart = weekStartOf(t);
      const existing = await repos.plans.forWeek(weekStart);
      if (!force && !shouldRegenerate(existing, weekStart, profile.levelId, enabledTypeIds(game))) return existing;

      const previous = await repos.plans.latestBefore(weekStart);
      let completionLastWeek: number | null = null;
      if (previous) {
        const logs = await repos.activity.range(previous.days[0].date, previous.days[6].date);
        completionLastWeek = completionRate(previous, new Set(logs.flatMap((l) => l.tasksDone)));
      }
      const plan = generateWeeklyPlan({
        game,
        levelId: profile.levelId,
        minutesPerDay: profile.minutesPerDay,
        weekStart,
        themeStats: await this.themeStats(),
        dueReviews: await repos.srs.dueCount('repMove', t),
        repertoireCards: (await repos.srs.byKind('repMove')).length,
        studiedConcepts: await repos.concepts.studied(),
        masteredEndgames: (await repos.endgames.all()).filter((p) => p.mastered).map((p) => p.endgameId),
        importedGames: (await repos.games.list()).length,
        dueEndgames: [...new Set((await repos.srs.byKind('endgame')).filter((c) => c.srs.due <= t).flatMap((c) => (c.groupId ? [c.groupId] : [])))],
        completionLastWeek,
        now: t,
      });
      return repos.plans.save(plan);
    },

    /** Move the profile to the level matching its global puzzle rating, if the user opted in. */
    levelFor(rating: number) {
      return levelForRating(rating);
    },
  };
}

export type Training = ReturnType<typeof createTraining>;
