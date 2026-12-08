import { dateKey } from '../../core/plan/dates';
import type { ChessStudyDB } from '../db';
import type { DailyLog, EndgameProgress, PuzzleRecord, SrsCard, ThemeRating } from '../models';
import type { Repos } from './types';

const uuid = () => crypto.randomUUID();
const PROFILE_ID = 'me';

export function createDexieRepos(db: ChessStudyDB, now: () => number = Date.now): Repos {
  const emptyDay = (date: string): DailyLog => ({
    id: date,
    date,
    updatedAt: now(),
    minutesByType: {},
    tasksDone: [],
    puzzlesSolved: 0,
    puzzlesFailed: 0,
    reviews: 0,
  });
  const updateDay = (date: string, fn: (d: DailyLog) => void) =>
    db.transaction('rw', db.dailyLog, async () => {
      const d = (await db.dailyLog.get(date)) ?? emptyDay(date);
      fn(d);
      d.updatedAt = now();
      await db.dailyLog.put(d);
    });
  const live = <T extends { deletedAt?: number }>(xs: T[]) => xs.filter((x) => !x.deletedAt);

  return {
    profile: {
      get: () => db.profile.get(PROFILE_ID),
      async save(p) {
        const existing = await db.profile.get(PROFILE_ID);
        const record = { ...existing, ...p, id: PROFILE_ID, updatedAt: now(), createdAt: existing?.createdAt ?? p.createdAt ?? now() };
        await db.profile.put(record);
        return record;
      },
    },

    plans: {
      forWeek: (weekStart) => db.weeklyPlans.get(weekStart),
      latestBefore: async (weekStart) => (await db.weeklyPlans.where('weekStart').below(weekStart).reverse().sortBy('weekStart'))[0],
      async save(plan) {
        const record = { ...plan, id: plan.weekStart, updatedAt: now() };
        await db.weeklyPlans.put(record);
        return record;
      },
    },

    activity: {
      day: (date) => db.dailyLog.get(date),
      range: (from, to) => db.dailyLog.where('date').between(from, to, true, true).toArray(),
      all: () => db.dailyLog.toArray(),
      addMinutes: (date, type, minutes) =>
        updateDay(date, (d) => {
          d.minutesByType[type] = Math.round(((d.minutesByType[type] ?? 0) + minutes) * 10) / 10;
        }),
      setTaskDone: (date, taskId, done) =>
        updateDay(date, (d) => {
          d.tasksDone = done ? [...new Set([...d.tasksDone, taskId])] : d.tasksDone.filter((t) => t !== taskId);
        }),
      countPuzzle: (date, solved) =>
        updateDay(date, (d) => {
          if (solved) d.puzzlesSolved++;
          else d.puzzlesFailed++;
        }),
      countReview: (date) =>
        updateDay(date, (d) => {
          d.reviews++;
        }),
    },

    repertoires: {
      list: async () => live(await db.repertoires.toArray()).sort((a, b) => a.name.localeCompare(b.name)),
      get: (id) => db.repertoires.get(id),
      async create(r) {
        const record = { ...r, id: uuid(), updatedAt: now() };
        await db.repertoires.add(record);
        return record;
      },
      async rename(id, name) {
        await db.repertoires.update(id, { name, updatedAt: now() });
      },
      async remove(id) {
        await db.transaction('rw', [db.repertoires, db.repNodes, db.srsCards], async () => {
          await db.repertoires.delete(id);
          await db.repNodes.where('repertoireId').equals(id).delete();
          await db.srsCards.where('groupId').equals(id).delete();
        });
      },
      nodes: (repertoireId) => db.repNodes.where('repertoireId').equals(repertoireId).toArray(),
      allNodes: () => db.repNodes.toArray(),
      async addNodes(nodes, srs) {
        const t = now();
        const cards: SrsCard[] = nodes
          .filter((n) => n.isUserMove)
          .map((n) => {
            const state = srs(t);
            return { id: uuid(), kind: 'repMove', refId: n.id, groupId: n.repertoireId, srs: state, due: state.due, updatedAt: t };
          });
        await db.transaction('rw', [db.repNodes, db.srsCards], async () => {
          await db.repNodes.bulkPut(nodes.map((n) => ({ ...n, updatedAt: t })));
          await db.srsCards.bulkPut(cards);
        });
      },
      async removeNodes(ids) {
        await db.transaction('rw', [db.repNodes, db.srsCards], async () => {
          await db.repNodes.bulkDelete(ids);
          await db.srsCards.where('refId').anyOf(ids).delete();
        });
      },
    },

    srs: {
      byGroup: (groupId) => db.srsCards.where('groupId').equals(groupId).toArray(),
      byKind: (kind) => db.srsCards.where('[kind+due]').between([kind, -Infinity], [kind, Infinity]).toArray(),
      dueCount: (kind, t) => db.srsCards.where('[kind+due]').between([kind, -Infinity], [kind, t], true, true).count(),
      async put(cards) {
        const t = now();
        await db.srsCards.bulkPut(cards.map((c) => ({ ...c, due: c.srs.due, updatedAt: t })));
      },
      async logReview(cardId, grade, elapsedMs, ts) {
        await db.reviewLog.add({ id: uuid(), cardId, grade, elapsedMs, ts, updatedAt: now() });
      },
    },

    puzzles: {
      bulkPut: async (ps) => {
        await db.puzzles.bulkPut(ps);
      },
      get: (id) => db.puzzles.get(id),
      async find(theme, min, max, exclude, limit) {
        const out: PuzzleRecord[] = [];
        await db.puzzles
          .where('themes')
          .equals(theme)
          .until(() => out.length >= limit)
          .each((p) => {
            if (p.rating >= min && p.rating <= max && !exclude.has(p.id)) out.push(p);
          });
        return out;
      },
      attemptedIds: async () => new Set((await db.puzzleAttempts.toArray()).map((a) => a.puzzleId)),
      async recordAttempt(a) {
        await db.puzzleAttempts.add({ ...a, id: uuid(), updatedAt: now() });
      },
      attempts: (since = 0) => db.puzzleAttempts.where('ts').aboveOrEqual(since).toArray(),
      count: () => db.puzzles.count(),
    },

    ratings: {
      all: () => db.themeRatings.toArray(),
      get: (themeId) => db.themeRatings.get(themeId),
      async update(themeId, r, solved, ts) {
        return db.transaction('rw', db.themeRatings, async () => {
          const prev = await db.themeRatings.get(themeId);
          const day = dateKey(ts);
          const history = [...(prev?.history ?? [])];
          const point = { ts, rating: Math.round(r.rating) };
          if (history.length && dateKey(history[history.length - 1].ts) === day) history[history.length - 1] = point;
          else history.push(point);
          const record: ThemeRating = {
            id: themeId,
            themeId,
            rating: r.rating,
            rd: r.rd,
            vol: r.vol,
            attempts: (prev?.attempts ?? 0) + 1,
            solved: (prev?.solved ?? 0) + (solved ? 1 : 0),
            history,
            updatedAt: now(),
          };
          await db.themeRatings.put(record);
          return record;
        });
      },
    },

    concepts: {
      studied: async () => live(await db.concepts.toArray()).map((c) => c.conceptId),
      async setStudied(conceptId, studied) {
        if (studied) await db.concepts.put({ id: conceptId, conceptId, studiedAt: now(), updatedAt: now() });
        else await db.concepts.delete(conceptId);
      },
    },

    endgames: {
      all: () => db.endgameProgress.toArray(),
      get: (endgameId) => db.endgameProgress.get(endgameId),
      record: (endgameId, success, moves, ts, masteryStreak) =>
        db.transaction('rw', db.endgameProgress, async () => {
          const prev = await db.endgameProgress.get(endgameId);
          const streak = success ? (prev?.streak ?? 0) + 1 : 0;
          const record: EndgameProgress = {
            id: endgameId,
            endgameId,
            attempts: (prev?.attempts ?? 0) + 1,
            successes: (prev?.successes ?? 0) + (success ? 1 : 0),
            streak,
            mastered: (prev?.mastered ?? false) || streak >= masteryStreak,
            bestMoves: success ? Math.min(moves, prev?.bestMoves ?? Infinity) : prev?.bestMoves,
            lastTs: ts,
            updatedAt: now(),
          };
          await db.endgameProgress.put(record);
          return record;
        }),
    },

    games: {
      list: () => db.importedGames.orderBy('importedAt').reverse().toArray(),
      get: (id) => db.importedGames.get(id),
      async save(game, puzzles, cards) {
        const t = now();
        await db.transaction('rw', [db.importedGames, db.puzzles, db.srsCards], async () => {
          await db.importedGames.put({ ...game, updatedAt: t });
          await db.puzzles.bulkPut(puzzles);
          await db.srsCards.bulkPut(cards.map((c) => ({ ...c, due: c.srs.due, updatedAt: t })));
        });
      },
      async updateReview(id, ply, patch) {
        await db.transaction('rw', db.importedGames, async () => {
          const g = await db.importedGames.get(id);
          if (!g) return;
          const reviews = g.reviews.map((r) => (r.ply === ply ? { ...r, ...patch } : r));
          await db.importedGames.put({ ...g, reviews, updatedAt: now() });
        });
      },
      async remove(id) {
        await db.transaction('rw', [db.importedGames, db.puzzles, db.srsCards, db.puzzleAttempts], async () => {
          const game = await db.importedGames.get(id);
          const ids = game?.puzzleIds ?? [];
          await db.importedGames.delete(id);
          await db.puzzles.bulkDelete(ids);
          await db.srsCards.where('groupId').equals(id).delete();
          await db.puzzleAttempts.where('puzzleId').anyOf(ids).delete();
        });
      },
    },

    settings: {
      get: async <T,>(key: string) => (await db.settings.get(key))?.value as T | undefined,
      async set(key, value) {
        await db.settings.put({ key, value });
      },
    },
  };
}
