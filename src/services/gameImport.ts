import {
  gameId,
  guessUserColor,
  puzzlesFrom,
  reviewMoves,
  whiteCurve,
  type Eval,
  type PositionEval,
  type Candidate,
  type MoveReview,
} from '../core/analysis/gameReview';
import { explainMove, type Explanation } from '../core/analysis/explain';
import type { Color, GameRules } from '../core/game/types';
import { parsePgn, resolveGame, type PgnGame } from '../core/pgn/pgn';
import type { Scheduler } from '../core/srs/types';
import type { ImportedGame, PuzzleRecord, SrsCard } from '../data/models';
import type { Repos } from '../data/repositories/types';
import type { Analysis, AnalyseOptions } from '../engine/engineClient';

/** Candidate moves looked at in the user's positions, so near-equal alternatives also solve the puzzles. */
const USER_MULTIPV = 3;
/** Engine plies kept per candidate line, for the explanations. */
const PV_KEEP = 8;
/** Engine time per position when explaining a move of a game imported before explanations existed. */
const EXPLAIN_MS = 1000;

const flip = (e: Eval): Eval => ('mate' in e ? { mate: -e.mate } : { cp: -e.cp });
const needsExplaining = (r: MoveReview) => !!r.best && (r.kind === 'inaccuracy' || r.kind === 'mistake' || r.kind === 'blunder');

export interface ParsedGame {
  headers: Record<string, string>;
  startFen: string;
  moves: { san: string; uci: string; fenBefore: string; fenAfter: string }[];
  guessedColor: Color;
}

/** Parse pasted PGN (or bare moves) and resolve the main line of the first game. Throws with a readable message. */
export function parseGameText(text: string, rules: GameRules): ParsedGame & { extraGames: number } {
  const games = parsePgn(text).filter((g) => g.moves.length > 0);
  if (!games.length) throw new Error('No moves found. Paste the game’s PGN or its moves, like “1. e4 e5 2. Nf3 …”.');
  const g: PgnGame = games[0];
  const { startFen, moves } = resolveGame(g, rules);
  const main: ParsedGame['moves'] = [];
  for (let n = moves[0]; n; n = n.children[0]) main.push({ san: n.san, uci: n.uci, fenBefore: n.fenBefore, fenAfter: n.fenAfter });
  if (main.length < 2) throw new Error('The game needs at least two moves.');
  return { headers: g.headers, startFen, moves: main, guessedColor: guessUserColor(g.headers), extraGames: games.length - 1 };
}

export interface GameImportDeps {
  repos: Repos;
  rules: GameRules;
  scheduler: Scheduler;
  analyse: (fen: string, o: AnalyseOptions) => Promise<Analysis>;
  now?: () => number;
}

export function createGameImport({ repos, rules, scheduler, analyse, now = Date.now }: GameImportDeps) {
  /** Evaluate every position of the game. Game-over positions are scored without the engine. */
  async function evaluate(game: ParsedGame, user: Color, movetimeMs: number, onProgress?: (done: number, total: number) => void) {
    const fens = [game.startFen, ...game.moves.map((m) => m.fenAfter)];
    const out: PositionEval[] = [];
    for (let i = 0; i < fens.length; i++) {
      const fen = fens[i];
      if (rules.isCheckmate(fen)) out.push({ eval: { mate: 0 }, candidates: [] });
      else if (rules.isGameOver(fen)) out.push({ eval: { cp: 0 }, candidates: [] });
      else {
        const userToMove = rules.turn(fen) === user && i < game.moves.length;
        const a = await analyse(fen, { movetimeMs, multipv: userToMove ? USER_MULTIPV : 1 });
        const candidates: Candidate[] = a.lines.filter((l) => l.pv.length > 0).map((l) => ({ uci: l.pv[0], eval: l.score as Eval, pv: l.pv.slice(0, PV_KEEP) }));
        if (!candidates.length && a.bestMove && a.score) candidates.push({ uci: a.bestMove, eval: a.score });
        out.push({ eval: candidates[0]?.eval ?? a.score ?? { cp: 0 }, candidates });
      }
      onProgress?.(i + 1, fens.length);
    }
    return out;
  }

  return {
    /**
     * The explanation of one reviewed move. Games imported before explanations existed have none:
     * the engine looks at the positions after the best move and after the move played, and the result is saved.
     */
    async explain(gameId: string, ply: number): Promise<Explanation | null> {
      const g = await repos.games.get(gameId);
      const r = g?.reviews.find((x) => x.ply === ply);
      if (!g || !r || !needsExplaining(r)) return null;
      if (r.explanation) return r.explanation;
      let fen = g.startFen;
      for (const m of g.moves.slice(0, ply)) fen = rules.play(fen, m.uci)?.fenAfter ?? fen;
      const afterBest = rules.play(fen, r.best!);
      const afterPlayed = rules.play(fen, r.uci);
      if (!afterBest || !afterPlayed) return null;
      const line = async (f: string) => (rules.isGameOver(f) ? null : analyse(f, { movetimeMs: EXPLAIN_MS, multipv: 1 }));
      const a1 = await line(afterBest.fenAfter);
      const a2 = await line(afterPlayed.fenAfter);
      const explanation = explainMove({
        fenBefore: fen,
        played: r.uci,
        bestPv: [r.best!, ...(a1?.pv ?? []).slice(0, PV_KEEP - 1)],
        refutationPv: (a2?.pv ?? []).slice(0, PV_KEEP),
        before: r.before,
        after: r.after,
        bestEval: a1?.score ? flip(a1.score as Eval) : rules.isCheckmate(afterBest.fenAfter) ? { mate: 1 } : undefined,
        afterEval: (a2?.score as Eval | null) ?? undefined,
      });
      await repos.games.updateReview(gameId, ply, { explanation });
      return explanation;
    },

    /** The stored game with the same moves and colour, if it was imported before. */
    async existing(game: ParsedGame, user: Color) {
      return repos.games.get(gameId(game.startFen, game.moves.map((m) => m.san), user));
    },

    /** Analyse a parsed game, store it, and turn the user's mistakes into puzzles due now. */
    async importGame(
      pgn: string,
      game: ParsedGame,
      user: Color,
      opts: { movetimeMs: number; onProgress?: (done: number, total: number) => void },
    ): Promise<ImportedGame> {
      const positions = await evaluate(game, user, opts.movetimeMs, opts.onProgress);
      const reviews = reviewMoves(game.moves, positions, user, rules);
      for (const r of reviews) {
        if (!needsExplaining(r)) continue;
        const best = positions[r.ply].candidates[0];
        const reply = positions[r.ply + 1];
        r.explanation = explainMove({
          fenBefore: game.moves[r.ply].fenBefore,
          played: r.uci,
          bestPv: best?.pv ?? [r.best!],
          refutationPv: reply.candidates[0]?.pv ?? [],
          before: r.before,
          after: r.after,
          bestEval: positions[r.ply].eval,
          afterEval: reply.eval,
        });
      }
      const id = gameId(game.startFen, game.moves.map((m) => m.san), user);
      const t = now();
      const rating = (await repos.profile.get())?.currentRating ?? 1200;

      const puzzles: PuzzleRecord[] = puzzlesFrom(reviews, game.moves, positions).map((p) => ({
        id: `${id}:${p.ply}`,
        fen: p.fen,
        moves: p.moves,
        accept: p.accept,
        rating,
        themes: ['personal'],
        source: 'personal',
        origin: { gameId: id, ply: p.ply, played: p.played, kind: p.kind as 'mistake' | 'blunder' },
      }));
      const cards: SrsCard[] = puzzles.map((p) => {
        const srs = scheduler.newState(t);
        return { id: `personalPuzzle:${p.id}`, kind: 'personalPuzzle', refId: p.id, groupId: id, srs, due: srs.due, updatedAt: t };
      });

      const h = game.headers;
      const record: Omit<ImportedGame, 'updatedAt'> = {
        id,
        pgn,
        white: h.White && h.White !== '?' ? h.White : 'White',
        black: h.Black && h.Black !== '?' ? h.Black : 'Black',
        result: h.Result ?? '*',
        date: h.Date && !h.Date.includes('?') ? h.Date.replace(/\./g, '-') : undefined,
        opening: h.Opening,
        userColor: user,
        startFen: game.startFen,
        moves: game.moves.map(({ san, uci }) => ({ san, uci })),
        whiteWin: whiteCurve(positions, game.startFen, rules),
        reviews,
        puzzleIds: puzzles.map((p) => p.id),
        importedAt: t,
      };
      // Re-importing replaces the old review and its puzzles.
      await repos.games.remove(id);
      await repos.games.save(record, puzzles, cards);
      return { ...record, updatedAt: t };
    },
  };
}

export type GameImport = ReturnType<typeof createGameImport>;
