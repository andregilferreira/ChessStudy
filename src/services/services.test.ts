import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { chessGame } from '../content/chess';
import { playUser, startSession } from '../core/endgame/endgameSession';
import { chessRules } from '../core/game/chessRules';
import { mergeResolved } from '../core/openings/repertoire';
import { parsePgn, resolveGame } from '../core/pgn/pgn';
import { ChessStudyDB } from '../data/db';
import type { Repos } from '../data/repositories/types';
import { createDexieRepos } from '../data/repositories/dexieRepos';
import { createPuzzleSource, type ShardIndex } from './puzzleSource';
import { createTraining, scheduler } from './training';

let n = 0;
let clock = Date.UTC(2026, 11, 3, 10);
const now = () => clock;
let repos: Repos;

beforeEach(async () => {
  const db = new ChessStudyDB(`test-${n++}`);
  repos = createDexieRepos(db, now);
  await repos.profile.save({
    currentRating: 1300,
    targetRating: 1600,
    minutesPerDay: 30,
    preferredColor: 'white',
    preferredOpenings: [],
    levelId: 'intermediate',
    variant: 'chess',
  });
});

async function seedRepertoire() {
  const rep = await repos.repertoires.create({ name: 'Italian', color: 'white', rootFen: chessRules.startFen, variant: 'chess' });
  const [g] = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5 a6 4. Ba4) 3... Bc5 4. c3 *');
  const resolved = resolveGame(g, chessRules);
  let id = 0;
  const nodes = mergeResolved([], resolved.moves, { repertoireId: rep.id, color: 'white', rules: chessRules, newId: () => `n${id++}` });
  await repos.repertoires.addNodes(nodes, (t) => scheduler.newState(t));
  return { rep, nodes };
}

describe('opening drill', () => {
  it('creates one card per user move and serves a due line', async () => {
    const { rep, nodes } = await seedRepertoire();
    const cards = await repos.srs.byGroup(rep.id);
    expect(cards).toHaveLength(nodes.filter((x) => x.isUserMove).length);
    const training = createTraining(repos, now);
    const next = await training.nextLine(rep.id);
    expect(next).not.toBeNull();
    expect(next!.line[0].san).toBe('e4');
  });

  it('a mistake re-queues the rest of the line', async () => {
    const { rep } = await seedRepertoire();
    const training = createTraining(repos, now);
    // Learn everything once so nothing is due.
    for (const c of await repos.srs.byGroup(rep.id)) await training.reviewMove(c, 'easy', 2000, [], []);
    clock += 60_000;
    expect(await training.nextLine(rep.id)).toBeNull();

    const nodes = await repos.repertoires.nodes(rep.id);
    const cards = await repos.srs.byGroup(rep.id);
    const byRef = new Map(cards.map((c) => [c.refId, c]));
    const e4 = nodes.find((x) => x.san === 'e4')!;
    const line = [e4, ...nodes.filter((x) => x.san === 'Nf3' || x.san === 'Bc4' || x.san === 'c3')];
    const lineCards = line.map((x) => byRef.get(x.id)!);

    await training.reviewMove(byRef.get(e4.id)!, 'again', 5000, line, lineCards);
    const after = new Map((await repos.srs.byGroup(rep.id)).map((c) => [c.refId, c]));
    for (const x of line.slice(1)) expect(after.get(x.id)!.due).toBeLessThanOrEqual(clock);
    // Bb5 is a different line and stays scheduled later.
    const bb5 = nodes.find((x) => x.san === 'Bb5')!;
    expect(after.get(bb5.id)!.due).toBeGreaterThan(clock);
    expect(await repos.srs.dueCount('repMove', clock)).toBeGreaterThanOrEqual(3);
    expect((await repos.activity.day('2026-12-03'))!.reviews).toBe(cards.length + 1);
  });
});

describe('tactics', () => {
  const index: ShardIndex = {
    bands: [
      { id: '1200-1600', min: 1200, max: 1600 },
      { id: '1600-2000', min: 1600, max: 2000 },
    ],
    tiers: { core: { fork: { '1200-1600': 2 } }, extra: { fork: { '1600-2000': 1 } } },
  };
  const shards: Record<string, unknown> = {
    'puzzles/index.json': index,
    'puzzles/core/fork/1200-1600.json': [
      ['p1', 'r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24', 'f2g3 e6e7 b2b1 b3c1 b1c1 h6c1', 1300, 'fork crushing'],
      ['p2', 'r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24', 'f2g3 e6e7 b2b1 b3c1 b1c1 h6c1', 1350, 'fork'],
    ],
    'puzzles/extra/fork/1600-2000.json': [['p3', 'r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24', 'f2g3 e6e7', 1700, 'fork']],
  };
  const fetched: string[] = [];
  const fetchJson = async <T,>(path: string) => {
    fetched.push(path);
    return shards[path] as T;
  };

  it('loads only needed shards, skips attempted puzzles, then falls back to the extra tier', async () => {
    fetched.length = 0;
    const source = createPuzzleSource({ puzzles: repos.puzzles, settings: repos.settings, fetchJson, random: () => 0 });
    const training = createTraining(repos, now);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const p = await source.next({ themes: ['fork'], rating: 1300 });
      expect(p).not.toBeNull();
      seen.push(p!.id);
      await training.recordPuzzle(p!, true, 10_000);
      source.markAttempted(p!.id);
    }
    expect(new Set(seen)).toEqual(new Set(['p1', 'p2', 'p3']));
    expect(fetched.filter((f) => f.includes('extra'))).toHaveLength(1);
    expect(fetched.filter((f) => f === 'puzzles/core/fork/1200-1600.json')).toHaveLength(1);
  });

  it('updates the global and theme ratings', async () => {
    const training = createTraining(repos, now);
    const p = { id: 'x', fen: '', moves: [], rating: 1300, themes: ['fork', 'pin', 'crushing'], source: 'lichess' as const };
    const r = await training.recordPuzzle(p, false, 30_000);
    expect(r.after).toBeLessThan(r.before);
    const ids = (await repos.ratings.all()).map((x) => x.themeId).sort();
    expect(ids).toEqual(['fork', 'global', 'pin']);
    const day = await repos.activity.day('2026-12-03');
    expect(day!.puzzlesFailed).toBe(1);
    expect(day!.minutesByType.tactics).toBe(0.5);
  });

  it('generates a plan once per week', async () => {
    const training = createTraining(repos, now);
    const a = await training.ensurePlan();
    const b = await training.ensurePlan();
    expect(a!.days).toHaveLength(7);
    expect(b!.generatedAt).toBe(a!.generatedAt);
  });
});

describe('endgames', () => {
  const def = chessGame.endgames.find((e) => e.id === 'kqk')!;
  const mateIn1 = (fen: string) => {
    // Any won session will do for recording; build one by mating from a fixed position.
    let s = startSession('7k/8/6K1/8/8/8/8/Q7 w - - 0 1', { kind: 'mate' }, chessRules);
    s = playUser(s, 'a1a8', chessRules)!;
    return { ...s, startFen: fen };
  };

  it('creates one card per position once and picks the most overdue', async () => {
    const training = createTraining(repos, now);
    const cards = await training.endgameCards(def);
    expect(cards).toHaveLength(def.fens.length);
    expect(await training.endgameCards(def)).toEqual(cards);
    // Concurrent first use (e.g. a double-mounted effect) must not duplicate cards.
    await Promise.all([training.endgameCards(chessGame.endgames[1]), training.endgameCards(chessGame.endgames[1])]);
    expect(await repos.srs.byGroup(chessGame.endgames[1].id)).toHaveLength(chessGame.endgames[1].fens.length);
    expect(await training.nextEndgamePosition(def)).toBe(0);
    expect(await training.nextEndgamePosition(def, 0)).toBe(1);
  });

  it('records results, schedules the position and marks mastery after three wins in a row', async () => {
    const training = createTraining(repos, now);
    const won = mateIn1(def.fens[0]);
    const lost = { ...won, status: 'lost' as const };
    await training.recordEndgame(def, 0, won, 60_000);
    await training.recordEndgame(def, 1, lost, 60_000);
    let p = await repos.endgames.get('kqk');
    expect(p).toMatchObject({ attempts: 2, successes: 1, streak: 0, mastered: false, bestMoves: 1 });
    // The won position is pushed out; the failed one stays due soon.
    expect(await training.nextEndgamePosition(def)).not.toBe(0);
    for (let i = 0; i < 3; i++) await training.recordEndgame(def, 2, won, 30_000);
    p = await repos.endgames.get('kqk');
    expect(p).toMatchObject({ streak: 3, mastered: true });
    await training.recordEndgame(def, 2, lost, 30_000);
    expect((await repos.endgames.get('kqk'))!.mastered).toBe(true);
    const plan = await training.ensurePlan(true);
    expect(plan).toBeDefined();
    const log = await repos.activity.range('2026-12-03', '2026-12-03');
    expect(log[0].minutesByType.endgames).toBeGreaterThan(0);
  });
});
