import type { GameRules } from '../game/types';

/**
 * Puzzle in Lichess format: `fen` is the position BEFORE the opponent's move.
 * `moves[0]` is the opponent's setup move; the solver plays moves[1], moves[3], …
 * and the opponent replies with moves[2], moves[4], …
 */
export interface Puzzle {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
  /** Other first solver moves that also solve the puzzle (for one-move puzzles from the user's games). */
  accept?: string[];
}

export type PuzzleStatus = 'playing' | 'solved' | 'failed';

export interface PuzzleState {
  puzzle: Puzzle;
  /** Current position. */
  fen: string;
  /** Index into puzzle.moves of the next move the solver must play. */
  ply: number;
  status: PuzzleStatus;
  /** Last move played on the board (UCI), for highlighting. */
  lastMove?: string;
  /** Moves played by both sides so far after the setup move (UCI). */
  history: string[];
}

export type MoveResult =
  | { kind: 'correct'; state: PuzzleState; reply: string }
  | { kind: 'solved'; state: PuzzleState }
  | { kind: 'wrong'; state: PuzzleState; expected: string }
  | { kind: 'illegal'; state: PuzzleState };

export function startPuzzle(puzzle: Puzzle, rules: GameRules): PuzzleState {
  if (puzzle.moves.length < 2) throw new Error(`Puzzle ${puzzle.id} has no solution moves`);
  const setup = rules.play(puzzle.fen, puzzle.moves[0]);
  if (!setup) throw new Error(`Puzzle ${puzzle.id}: illegal setup move ${puzzle.moves[0]}`);
  return { puzzle, fen: setup.fenAfter, ply: 1, status: 'playing', lastMove: setup.uci, history: [] };
}

/** The colour the solver plays. */
export function solverColor(state: PuzzleState, rules: GameRules) {
  return rules.turn(startPuzzle(state.puzzle, rules).fen);
}

/**
 * Check the solver's move. The expected move must match exactly (including
 * promotion piece), except that any move delivering checkmate solves the
 * puzzle, as on Lichess.
 */
export function submitMove(state: PuzzleState, uci: string, rules: GameRules): MoveResult {
  if (state.status !== 'playing') return { kind: 'illegal', state };
  const played = rules.play(state.fen, uci);
  if (!played) return { kind: 'illegal', state };

  const { moves } = state.puzzle;
  const expected = moves[state.ply];
  const isMate = rules.isCheckmate(played.fenAfter);

  const alternative = state.ply === 1 && !!state.puzzle.accept?.includes(played.uci);
  if (alternative) {
    const history = [...state.history, played.uci];
    return { kind: 'solved', state: { ...state, status: 'solved', fen: played.fenAfter, lastMove: played.uci, ply: moves.length, history } };
  }

  if (played.uci !== expected && !isMate) {
    return {
      kind: 'wrong',
      expected,
      state: { ...state, status: 'failed', fen: played.fenAfter, lastMove: played.uci, history: [...state.history, played.uci] },
    };
  }

  const history = [...state.history, played.uci];
  const isLast = state.ply >= moves.length - 1;
  if (isMate || isLast) {
    return { kind: 'solved', state: { ...state, status: 'solved', fen: played.fenAfter, lastMove: played.uci, ply: moves.length, history } };
  }

  const replyUci = moves[state.ply + 1];
  const reply = rules.play(played.fenAfter, replyUci);
  if (!reply) throw new Error(`Puzzle ${state.puzzle.id}: illegal reply ${replyUci}`);
  return {
    kind: 'correct',
    reply: reply.uci,
    state: {
      ...state,
      fen: reply.fenAfter,
      ply: state.ply + 2,
      lastMove: reply.uci,
      history: [...history, reply.uci],
    },
  };
}

/** The next solver move in the solution, for hints. */
export function hint(state: PuzzleState): string | undefined {
  return state.status === 'playing' ? state.puzzle.moves[state.ply] : undefined;
}

/** Number of moves the solver must find. */
export function solverMoveCount(puzzle: Puzzle): number {
  return Math.floor(puzzle.moves.length / 2);
}
