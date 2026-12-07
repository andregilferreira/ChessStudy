import type { EndgameGoal } from '../../content/schema';
import type { Color, GameRules } from '../game/types';

/**
 * Pure state machine for one endgame drill: the user plays from a start
 * position against the engine until the goal is reached or missed.
 * The engine is not called here; the caller passes in its move and the
 * evaluation it gave for the position it moved from.
 */

/** Win goals end when the user's eval stays below this (pawns) for EVAL_STREAK engine turns. */
export const WIN_MIN_EVAL = 1.5;
/** Defensive goals end when the user's eval stays below this. */
export const LOST_EVAL = -2.5;
export const EVAL_STREAK = 2;

export type EndReason =
  | 'mate' // user delivered mate
  | 'promoted'
  | 'pawnStopped'
  | 'held' // drew by holding long enough
  | 'deadDraw' // reached a theoretical draw (good when defending)
  | 'mated' // user got mated
  | 'opponentPromoted'
  | 'drawn' // drew when a win was required
  | 'evalLost' // engine says the result has slipped
  | 'tooSlow'; // ran out of moves

export type SessionStatus = 'userTurn' | 'engineTurn' | 'won' | 'lost';

export interface PlayedPly {
  uci: string;
  san: string;
  by: 'user' | 'engine';
}

export interface EndgameSession {
  goal: EndgameGoal;
  evalCheck: boolean;
  startFen: string;
  fen: string;
  user: Color;
  status: SessionStatus;
  reason?: EndReason;
  /** Draw detail when `reason` is drawn/deadDraw. */
  drawKind?: 'stalemate' | 'insufficient' | 'fiftyMove' | 'repetition' | 'pawnGone';
  plies: PlayedPly[];
  userMoves: number;
  hints: number;
  /** Occurrences of each position (board, side, castling, ep) for threefold repetition. */
  seen: Record<string, number>;
  lowEvalStreak: number;
  /** Last eval from the user's point of view, in pawns. */
  userEval?: number;
  /** Square of a piece the user just promoted, until it survives the reply. */
  promotedOn?: string;
}

const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

export function startSession(fen: string, goal: EndgameGoal, rules: GameRules, evalCheck = true): EndgameSession {
  return {
    goal,
    evalCheck,
    startFen: fen,
    fen,
    user: rules.turn(fen),
    status: 'userTurn',
    plies: [],
    userMoves: 0,
    hints: 0,
    seen: { [rules.normalizeFen(fen)]: 1 },
    lowEvalStreak: 0,
  };
}

function end(s: EndgameSession, won: boolean, reason: EndReason, drawKind?: EndgameSession['drawKind']): EndgameSession {
  return { ...s, status: won ? 'won' : 'lost', reason, ...(drawKind ? { drawKind } : {}) };
}

const isDefensive = (g: EndgameGoal) => g.kind === 'draw';

/** Checks that apply after either side moves. */
function afterMove(s: EndgameSession, rules: GameRules, mover: Color): EndgameSession {
  const { fen } = s;
  const userMoved = mover === s.user;
  if (rules.isCheckmate(fen)) return end(s, userMoved, userMoved ? 'mate' : 'mated');

  const mat = rules.material(fen);
  const opp = mat[other(s.user)];
  const mine = mat[s.user];

  if (s.goal.kind === 'stopPawn' && opp.pawns === 0) return end(s, true, 'pawnStopped');
  // Defending: once the attacker has no pawns and no extra material left, it is a dead draw.
  if (isDefensive(s.goal) && opp.pawns === 0 && opp.points <= mine.points) return end(s, true, 'deadDraw', 'pawnGone');

  const draw = rules.drawReason(fen) ?? (s.seen[rules.normalizeFen(fen)] >= 3 ? 'repetition' : null);
  if (draw) return isDefensive(s.goal) ? end(s, true, 'deadDraw', draw) : end(s, false, 'drawn', draw);
  return s;
}

function record(s: EndgameSession, rules: GameRules, fen: string, ply: PlayedPly): EndgameSession {
  const key = rules.normalizeFen(fen);
  return { ...s, fen, plies: [...s.plies, ply], seen: { ...s.seen, [key]: (s.seen[key] ?? 0) + 1 } };
}

/** The user's move. Returns null if it is illegal or not the user's turn. */
export function playUser(s: EndgameSession, uci: string, rules: GameRules): EndgameSession | null {
  if (s.status !== 'userTurn') return null;
  const played = rules.play(s.fen, uci);
  if (!played) return null;
  let next = record(s, rules, played.fenAfter, { uci: played.uci, san: played.san, by: 'user' });
  next = { ...next, userMoves: s.userMoves + 1, status: 'engineTurn' };

  if (played.uci.length === 5) next.promotedOn = played.uci.slice(2, 4);
  // Move limits are checked after the reply, so a promotion on the last move still counts.
  return afterMove(next, rules, s.user);
}

/**
 * The engine's reply. `evalBefore` is the engine's score (pawns, engine's
 * point of view) for the position it moved from; omit it when unknown.
 */
export function playEngine(s: EndgameSession, uci: string, rules: GameRules, evalBefore?: number): EndgameSession {
  if (s.status !== 'engineTurn') throw new Error('Not the engine’s turn');
  const played = rules.play(s.fen, uci);
  if (!played) throw new Error(`Illegal engine move ${uci}`);
  let next = record(s, rules, played.fenAfter, { uci: played.uci, san: played.san, by: 'engine' });
  next.status = 'userTurn';

  if (evalBefore !== undefined) {
    const userEval = -evalBefore;
    const low = isDefensive(s.goal) || (s.goal.kind === 'stopPawn' && !hasPieces(rules, s.fen, s.user)) ? userEval < LOST_EVAL : userEval < WIN_MIN_EVAL;
    next.userEval = userEval;
    next.lowEvalStreak = low ? s.lowEvalStreak + 1 : 0;
  }

  // Did the user's promoted piece survive?
  const promotedOn = s.promotedOn;
  delete next.promotedOn;

  next = afterMove(next, rules, other(s.user));
  if (next.status !== 'userTurn') return next;

  if (played.uci.length === 5) return end(next, false, 'opponentPromoted');
  if (promotedOn && s.goal.kind === 'promote' && played.uci.slice(2, 4) !== promotedOn) return end(next, true, 'promoted');

  const g = s.goal;
  if (g.kind === 'draw' && next.userMoves >= g.holdMoves) return end(next, true, 'held');
  if (g.kind !== 'draw' && g.maxMoves && next.userMoves >= g.maxMoves) return end(next, false, 'tooSlow');
  if (s.evalCheck && next.lowEvalStreak >= EVAL_STREAK) return end(next, false, 'evalLost');
  return next;
}

/** Count a hint (it lowers the review grade). */
export function withHint(s: EndgameSession): EndgameSession {
  return { ...s, hints: s.hints + 1 };
}

function hasPieces(rules: GameRules, fen: string, side: Color): boolean {
  const m = rules.material(fen)[side];
  return m.points - m.pawns > 0;
}

/** SRS grade for a finished drill. */
export function sessionGrade(s: EndgameSession): 'again' | 'hard' | 'good' {
  if (s.status !== 'won') return 'again';
  return s.hints > 0 ? 'hard' : 'good';
}

export function describeEnd(s: EndgameSession): string {
  const draw = {
    stalemate: 'stalemate',
    insufficient: 'insufficient material',
    fiftyMove: 'the fifty-move rule',
    repetition: 'threefold repetition',
    pawnGone: 'the last pawn is gone',
  }[s.drawKind ?? 'stalemate'];
  switch (s.reason) {
    case 'mate':
      return `Checkmate in ${s.userMoves} moves.`;
    case 'promoted':
      return `Promoted in ${s.userMoves} moves.`;
    case 'pawnStopped':
      return 'The pawn is stopped.';
    case 'held':
      return `You held for ${s.userMoves} moves — a draw.`;
    case 'deadDraw':
      return `Draw by ${draw}.`;
    case 'mated':
      return 'You were checkmated.';
    case 'opponentPromoted':
      return 'The pawn promoted.';
    case 'drawn':
      return `Draw by ${draw} — this position is a win.`;
    case 'evalLost':
      return isDefensive(s.goal) ? 'The position is now lost.' : 'The win has slipped away — the engine now sees a draw.';
    case 'tooSlow':
      return `Not done within ${s.goal.kind === 'draw' ? s.goal.holdMoves : s.goal.maxMoves} moves.`;
    default:
      return '';
  }
}
