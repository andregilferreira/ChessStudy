import type { Color, GameRules } from '../game/types';
import type { Explanation } from './explain';

/**
 * Game review: classify the user's moves from engine evaluations and turn
 * the bad ones into puzzles. Pure; the engine calls live in the service.
 */

/** Engine score from the side to move's point of view (same shape as the engine's Score). */
export type Eval = { cp: number } | { mate: number };

export interface Candidate {
  uci: string;
  eval: Eval;
  /** The engine's line starting with this move (UCI), when kept. */
  pv?: string[];
}

/** Evaluation of one position of the game (index 0 = start position). */
export interface PositionEval {
  /** Side to move's view. */
  eval: Eval;
  /** Best moves, best first (several when analysed with multipv). Empty when the game is over. */
  candidates: Candidate[];
}

export type MoveKind = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface MoveReview {
  /** Index of the move in the game (0 = White's first move). */
  ply: number;
  san: string;
  uci: string;
  /** The user's winning chances (0–100) before and after the move. */
  before: number;
  after: number;
  kind: MoveKind;
  /** The engine's best move, when it differs from the move played. */
  best?: string;
  bestSan?: string;
  /** Why the move was bad and why the best move is better (inaccuracies, mistakes and blunders). */
  explanation?: Explanation;
}

/** Drops in winning chances (percentage points) for each class, as on Lichess. */
export const THRESHOLDS = { inaccuracy: 10, mistake: 20, blunder: 30 } as const;
/** Alternatives within this many points of the best move also solve a puzzle. */
export const ACCEPT_MARGIN = 5;

/** Winning chances (0–100) for the side to move, with the curve Lichess uses for centipawns. */
export function winPercent(e: Eval): number {
  if ('mate' in e) return e.mate > 0 ? 100 : 0;
  const cp = Math.max(-1000, Math.min(1000, e.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function classify(loss: number, played: string, best: string | undefined): MoveKind {
  if (best === undefined || played === best) return 'best';
  if (loss >= THRESHOLDS.blunder) return 'blunder';
  if (loss >= THRESHOLDS.mistake) return 'mistake';
  if (loss >= THRESHOLDS.inaccuracy) return 'inaccuracy';
  return 'good';
}

/** Reviews of the moves played by `user`. `positions` has one entry per position (moves.length + 1). */
export function reviewMoves(
  moves: { san: string; uci: string; fenBefore: string }[],
  positions: PositionEval[],
  user: Color,
  rules: GameRules,
): MoveReview[] {
  if (positions.length !== moves.length + 1) throw new Error('Need one evaluation per position');
  const out: MoveReview[] = [];
  moves.forEach((m, ply) => {
    if (rules.turn(m.fenBefore) !== user) return;
    const before = winPercent(positions[ply].eval);
    // After the move the opponent is to move, so flip the view.
    const after = 100 - winPercent(positions[ply + 1].eval);
    const best = positions[ply].candidates[0]?.uci;
    const kind = classify(before - after, m.uci, best);
    const review: MoveReview = { ply, san: m.san, uci: m.uci, before: round1(before), after: round1(after), kind };
    if (best && best !== m.uci) {
      review.best = best;
      review.bestSan = rules.play(m.fenBefore, best)?.san;
    }
    out.push(review);
  });
  return out;
}

/** White's winning chances after each position, for a graph. */
export function whiteCurve(positions: PositionEval[], startFen: string, rules: GameRules): number[] {
  const whiteFirst = rules.turn(startFen) === 'white';
  return positions.map((p, i) => {
    const w = winPercent(p.eval);
    return round1((i % 2 === 0) === whiteFirst ? w : 100 - w);
  });
}

export interface GamePuzzle {
  /** Position before the opponent's last move (Lichess puzzle format). */
  fen: string;
  /** [opponent's move, best move]. */
  moves: string[];
  /** Other moves that are about as good as the best one. */
  accept: string[];
  ply: number;
  played: string;
  kind: MoveKind;
}

/**
 * One puzzle per mistake or blunder: the opponent's previous move is the setup,
 * and the user must find the engine's best move (or one about as good).
 * A mistake on the game's very first move has no setup move and is skipped.
 */
export function puzzlesFrom(
  reviews: MoveReview[],
  moves: { uci: string; fenBefore: string }[],
  positions: PositionEval[],
): GamePuzzle[] {
  const out: GamePuzzle[] = [];
  for (const r of reviews) {
    if ((r.kind !== 'mistake' && r.kind !== 'blunder') || !r.best || r.ply === 0) continue;
    const prev = moves[r.ply - 1];
    const cands = positions[r.ply].candidates;
    const bestWin = winPercent(cands[0].eval);
    const accept = cands
      .slice(1)
      .filter((c) => c.uci !== r.uci && bestWin - winPercent(c.eval) <= ACCEPT_MARGIN)
      .map((c) => c.uci);
    out.push({ fen: prev.fenBefore, moves: [prev.uci, r.best], accept, ply: r.ply, played: r.uci, kind: r.kind });
  }
  return out;
}

/** The colour the user probably played: the side whose name doesn't look like an engine. */
export function guessUserColor(headers: Record<string, string>): Color {
  const bot = /\b(ai|stockfish|computer|engine|bot|level \d+)\b/i;
  const w = headers.White ?? '';
  const b = headers.Black ?? '';
  if (bot.test(w) && !bot.test(b)) return 'black';
  return 'white';
}

/** Short stable id for a game (FNV-1a over the start position and moves). */
export function gameId(startFen: string, sans: string[], user: Color): string {
  let h = 0x811c9dc5;
  for (const ch of `${startFen}|${user}|${sans.join(' ')}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return `g${(h >>> 0).toString(36)}${sans.length}`;
}

const round1 = (x: number) => Math.round(x * 10) / 10;
