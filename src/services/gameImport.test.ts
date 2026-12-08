import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { chessRules as rules } from '../core/game/chessRules';
import { ChessStudyDB } from '../data/db';
import { createDexieRepos } from '../data/repositories/dexieRepos';
import type { Repos } from '../data/repositories/types';
import type { Analysis } from '../engine/engineClient';
import { createGameImport, parseGameText } from './gameImport';
import { createTraining, scheduler } from './training';

const PGN = `[White "Me"]
[Black "lichess AI level 1"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`;

let n = 0;
let clock = Date.UTC(2026, 11, 7, 10);
const now = () => clock;
let repos: Repos;

/**
 * Fake engine: every position is equal except that White's 3. Bc4 is a blunder
 * (the best move there is 3. Nf3), and Black's 3... Nf6 allows mate.
 */
function fakeAnalyse(fen: string): Promise<Analysis> {
  const line = (uci: string, cp: number) => ({ depth: 10, multipv: 1, score: { cp }, pv: [uci] });
  const key = rules.normalizeFen(fen);
  const after = (sans: string[]) => {
    let f = rules.startFen;
    for (const s of sans) f = rules.playSan(f, s)!.fenAfter;
    return rules.normalizeFen(f);
  };
  let lines = [line(rules.legalMoves(fen)[0], 0)];
  if (key === after(['e4', 'e5', 'Qh5', 'Nc6'])) lines = [line('g1f3', 20), line('d2d3', 10), line('h5f3', -500)];
  if (key === after(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4'])) lines = [line('g7g6', 400)];
  return Promise.resolve({ bestMove: lines[0].pv[0], score: lines[0].score, pv: lines[0].pv, depth: 10, lines });
}

beforeEach(async () => {
  repos = createDexieRepos(new ChessStudyDB(`games-${n++}`), now);
  await repos.profile.save({
    currentRating: 1100,
    targetRating: 1500,
    minutesPerDay: 30,
    preferredColor: 'both',
    preferredOpenings: [],
    levelId: 'novice',
    variant: 'chess',
  });
});

describe('parseGameText', () => {
  it('reads the main line and guesses the colour', () => {
    const g = parseGameText(PGN, rules);
    expect(g.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']);
    expect(g.guessedColor).toBe('white');
    expect(g.extraGames).toBe(0);
  });

  it('explains empty or illegal input', () => {
    expect(() => parseGameText('hello', rules)).toThrow(/Illegal move|No moves/);
    expect(() => parseGameText('', rules)).toThrow(/No moves/);
    expect(() => parseGameText('1. e4 e5 2. Ke3', rules)).toThrow(/Illegal move Ke3/);
  });
});

describe('importGame', () => {
  it('stores the review, makes puzzles from the user’s mistakes, and schedules them', async () => {
    const gi = createGameImport({ repos, rules, scheduler, analyse: fakeAnalyse, now });
    const parsed = parseGameText(PGN, rules);
    const progress: number[] = [];
    const game = await gi.importGame(PGN, parsed, 'white', { movetimeMs: 10, onProgress: (d) => progress.push(d) });

    expect(progress).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(game.reviews.map((r) => r.ply)).toEqual([0, 2, 4, 6]);
    const bc4 = game.reviews.find((r) => r.ply === 4)!;
    expect(bc4.kind).toBe('blunder');
    expect(bc4.bestSan).toBe('Nf3');
    // Explained at import from the engine lines; good moves get no explanation.
    expect(bc4.explanation?.whyBad.length).toBeGreaterThan(0);
    expect(bc4.explanation?.whyBest[0]).toMatch(/^Nf3 /);
    expect(bc4.explanation?.bestLine).toMatch(/^3\. Nf3/);
    expect(game.reviews.find((r) => r.ply === 0)?.explanation).toBeUndefined();

    expect(game.puzzleIds).toEqual([`${game.id}:4`]);
    const puzzle = (await repos.puzzles.get(game.puzzleIds[0]))!;
    expect(puzzle.source).toBe('personal');
    expect(puzzle.moves).toEqual(['b8c6', 'g1f3']);
    // d3 is close enough to Nf3; Qf3 is not.
    expect(puzzle.accept).toEqual(['d2d3']);
    expect(puzzle.origin).toMatchObject({ gameId: game.id, ply: 4, played: 'f1c4', kind: 'blunder' });

    expect(await repos.srs.dueCount('personalPuzzle', clock)).toBe(1);
    expect(await gi.existing(parsed, 'white')).toBeDefined();
    expect(await gi.existing(parsed, 'black')).toBeUndefined();
  });

  it('replaces an earlier import of the same game, and deleting removes its puzzles', async () => {
    const gi = createGameImport({ repos, rules, scheduler, analyse: fakeAnalyse, now });
    const parsed = parseGameText(PGN, rules);
    await gi.importGame(PGN, parsed, 'white', { movetimeMs: 10 });
    const game = await gi.importGame(PGN, parsed, 'white', { movetimeMs: 10 });
    expect(await repos.games.list()).toHaveLength(1);
    expect(await repos.srs.byKind('personalPuzzle')).toHaveLength(1);

    await repos.games.remove(game.id);
    expect(await repos.games.list()).toHaveLength(0);
    expect(await repos.puzzles.get(game.puzzleIds[0])).toBeUndefined();
    expect(await repos.srs.byKind('personalPuzzle')).toHaveLength(0);
  });

  it('explains a move of an older game on demand and saves it', async () => {
    const gi = createGameImport({ repos, rules, scheduler, analyse: fakeAnalyse, now });
    const game = await gi.importGame(PGN, parseGameText(PGN, rules), 'white', { movetimeMs: 10 });
    await repos.games.updateReview(game.id, 4, { explanation: undefined });
    expect((await repos.games.get(game.id))!.reviews.find((r) => r.ply === 4)!.explanation).toBeUndefined();

    const e = await gi.explain(game.id, 4);
    expect(e?.whyBest[0]).toMatch(/^Nf3 develops the knight/);
    expect((await repos.games.get(game.id))!.reviews.find((r) => r.ply === 4)!.explanation).toEqual(e);
    // Puzzles and cards are untouched.
    expect(await repos.srs.byKind('personalPuzzle')).toHaveLength(1);
    expect(await gi.explain(game.id, 0)).toBeNull();
  });

  it('reviews a personal puzzle through the SRS', async () => {
    const gi = createGameImport({ repos, rules, scheduler, analyse: fakeAnalyse, now });
    await gi.importGame(PGN, parseGameText(PGN, rules), 'white', { movetimeMs: 10 });
    const training = createTraining(repos, now);

    const next = (await training.nextPersonalPuzzle())!;
    expect(next.puzzle.origin?.ply).toBe(4);
    expect(next.game?.white).toBe('Me');

    const { grade, card } = await training.reviewPersonalPuzzle(next.card, 'solved', 8000);
    expect(grade).toBe('good');
    expect(card.srs.due).toBeGreaterThan(clock);
    expect(await training.nextPersonalPuzzle()).toBeNull();
    expect((await repos.activity.day('2026-12-07'))?.reviews).toBe(1);

    clock += 30 * 86_400_000;
    expect(await training.nextPersonalPuzzle()).not.toBeNull();
  });
});
