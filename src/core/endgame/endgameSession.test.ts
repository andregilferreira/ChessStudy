import { describe, expect, it } from 'vitest';
import type { EndgameGoal } from '../../content/schema';
import { chessRules as rules } from '../game/chessRules';
import { describeEnd, playEngine, playUser, sessionGrade, startSession, withHint, type EndgameSession } from './endgameSession';

/** Plays alternating user/engine moves; engine moves may carry an eval (engine's view, pawns). */
function run(fen: string, goal: EndgameGoal, moves: (string | [string, number])[], evalCheck = true): EndgameSession {
  let s = startSession(fen, goal, rules, evalCheck);
  for (const m of moves) {
    if (s.status === 'userTurn') {
      const next = playUser(s, m as string, rules);
      if (!next) throw new Error(`illegal user move ${m}`);
      s = next;
    } else if (s.status === 'engineTurn') {
      const [uci, ev] = Array.isArray(m) ? m : [m, undefined];
      s = playEngine(s, uci, rules, ev);
    } else throw new Error(`session already ${s.status} before ${m}`);
  }
  return s;
}

const MATE: EndgameGoal = { kind: 'mate', maxMoves: 20 };

describe('endgame session', () => {
  it('starts with the side to move as the user', () => {
    const s = startSession('8/8/8/8/K7/7P/2k5/8 b - - 0 1', { kind: 'stopPawn' }, rules);
    expect(s.user).toBe('black');
    expect(s.status).toBe('userTurn');
  });

  it('wins on checkmate', () => {
    const s = run('7k/8/6K1/8/8/8/8/Q7 w - - 0 1', MATE, ['a1a8']);
    expect(s.status).toBe('won');
    expect(s.reason).toBe('mate');
    expect(describeEnd(s)).toBe('Checkmate in 1 moves.');
  });

  it('loses on stalemate when a win is required', () => {
    const s = run('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', MATE, ['g1g6']);
    expect(s.status).toBe('lost');
    expect(s.reason).toBe('drawn');
    expect(s.drawKind).toBe('stalemate');
  });

  it('rejects illegal moves and moves out of turn', () => {
    const s = startSession('7k/8/6K1/8/8/8/8/Q7 w - - 0 1', MATE, rules);
    expect(playUser(s, 'a1h1', rules)).not.toBeNull();
    expect(playUser(s, 'g6g8', rules)).toBeNull();
    expect(() => playEngine(s, 'h8g8', rules)).toThrow();
  });

  it('counts a promotion only once the new piece survives the reply', () => {
    const goal: EndgameGoal = { kind: 'promote' };
    const won = run('8/4P3/8/8/8/8/k7/4K3 w - - 0 1', goal, ['e7e8q', 'a2a3']);
    expect(won.status).toBe('won');
    expect(won.reason).toBe('promoted');

    // The king takes the new queen: bare kings, a draw.
    const lost = run('8/4Pk2/8/8/8/8/8/K7 w - - 0 1', goal, ['e7e8q', 'f7e8']);
    expect(lost.status).toBe('lost');
    expect(lost.drawKind).toBe('insufficient');
  });

  it('wins a draw goal after holding long enough', () => {
    const s = run('4k3/8/8/8/8/8/4P3/4K3 b - - 0 1', { kind: 'draw', holdMoves: 2 }, ['e8d7', 'e1d1', 'd7e7', 'd1e1']);
    expect(s.status).toBe('won');
    expect(s.reason).toBe('held');
  });

  it('loses a draw goal when the opponent promotes', () => {
    const s = run('8/6P1/8/8/8/8/8/k1K5 b - - 0 1', { kind: 'draw', holdMoves: 10 }, ['a1a2', 'g7g8q']);
    expect(s.status).toBe('lost');
    expect(s.reason).toBe('opponentPromoted');
  });

  it('treats threefold repetition as a failed win', () => {
    const shuffle = ['e1d1', 'e5e6', 'd1e1', 'e6e5'];
    const s = run('8/8/8/4k3/8/8/8/4K2Q w - - 0 1', MATE, [...shuffle, ...shuffle]);
    expect(s.status).toBe('lost');
    expect(s.drawKind).toBe('repetition');
  });

  it('stops the drill when the eval stays below a win', () => {
    const fen = '8/8/8/4k3/8/8/8/4K2Q w - - 0 1';
    const moves: (string | [string, number])[] = ['e1d1', ['e5e6', 0], 'd1e1', ['e6e5', 0]];
    const s = run(fen, MATE, moves);
    expect(s.status).toBe('lost');
    expect(s.reason).toBe('evalLost');
    expect(s.userEval).toBe(-0);

    // One bad eval is forgiven, and the check can be turned off.
    expect(run(fen, MATE, moves.slice(0, 2)).status).toBe('userTurn');
    expect(run(fen, MATE, moves, false).status).toBe('userTurn');
    // A winning eval resets the streak.
    expect(run(fen, MATE, ['e1d1', ['e5e6', 0], 'd1e1', ['e6e5', -9], 'e1d1', ['e5e6', 0]]).status).toBe('userTurn');
  });

  it('stops after the move limit', () => {
    const s = run('8/8/8/4k3/8/8/8/4K2Q w - - 0 1', { kind: 'mate', maxMoves: 1 }, ['e1d1', 'e5e6']);
    expect(s.status).toBe('lost');
    expect(s.reason).toBe('tooSlow');
  });

  it('wins a stop-the-pawn drill by capturing it', () => {
    const s = run('7k/8/8/p7/5K2/8/8/8 w - - 0 1', { kind: 'stopPawn', maxMoves: 10 }, ['f4e4', 'a5a4', 'e4d3', 'a4a3', 'd3c2', 'a3a2', 'c2b2', 'h8g7', 'b2a2']);
    expect(s.status).toBe('won');
    expect(s.reason).toBe('pawnStopped');
  });

  it('uses the defensive eval threshold for a bare king stopping a pawn', () => {
    // Even eval (0) is fine for a bare king; a clearly lost one twice is not.
    const goal: EndgameGoal = { kind: 'stopPawn', maxMoves: 10 };
    const fen = '7k/8/8/p7/5K2/8/8/8 w - - 0 1';
    expect(run(fen, goal, ['f4e4', ['a5a4', 0], 'e4d3', ['a4a3', 0]]).status).toBe('userTurn');
    expect(run(fen, goal, ['f4g4', ['a5a4', 5], 'g4g5', ['a4a3', 6]]).reason).toBe('evalLost');
  });

  it('grades the result for spaced repetition', () => {
    const won = run('7k/8/6K1/8/8/8/8/Q7 w - - 0 1', MATE, ['a1a8']);
    expect(sessionGrade(won)).toBe('good');
    expect(sessionGrade(withHint(won))).toBe('hard');
    expect(sessionGrade(run('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', MATE, ['g1g6']))).toBe('again');
  });
});
