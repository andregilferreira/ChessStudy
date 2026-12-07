import { describe, expect, it } from 'vitest';
import { chessRules as rules } from '../game/chessRules';
import { hint, solverColor, solverMoveCount, startPuzzle, submitMove, type Puzzle } from './puzzleChecker';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const p = (fen: string, moves: string[]): Puzzle => ({ id: 't', fen, moves, rating: 1500, themes: [] });

// Black plays a8a7, then White mates on the back rank. Both Re8# and Qd8# mate.
const backRank = p('r5k1/5ppp/8/8/8/8/5PPP/3QR1K1 b - - 0 1', ['a8a7', 'e1e8']);
// Two solver moves: after 1.e4 (setup) Black must play ...e5, then White Nf3, Black ...Nc6.
const multi = p(START, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
// Black plays h7h6, then White promotes.
const promo = p('7k/1P5p/8/8/8/8/8/K7 b - - 0 1', ['h7h6', 'b7b8q']);
const underpromo = p('7k/1P5p/8/8/8/8/8/K7 b - - 0 1', ['h7h6', 'b7b8n']);

describe('startPuzzle', () => {
  it("auto-plays the opponent's first move", () => {
    const s = startPuzzle(multi, rules);
    expect(s.lastMove).toBe('e2e4');
    expect(rules.turn(s.fen)).toBe('black');
    expect(s.ply).toBe(1);
    expect(s.status).toBe('playing');
    expect(solverColor(s, rules)).toBe('black');
  });

  it('rejects a puzzle with an illegal setup move', () => {
    expect(() => startPuzzle(p(START, ['e2e5', 'e7e5']), rules)).toThrow();
  });

  it('rejects a puzzle with no solution', () => {
    expect(() => startPuzzle(p(START, ['e2e4']), rules)).toThrow();
  });
});

describe('submitMove', () => {
  it('solves a one-move puzzle with the expected move', () => {
    const r = submitMove(startPuzzle(backRank, rules), 'e1e8', rules);
    expect(r.kind).toBe('solved');
    expect(r.state.status).toBe('solved');
  });

  it('accepts an alternative move that also mates', () => {
    const r = submitMove(startPuzzle(backRank, rules), 'd1d8', rules);
    expect(r.kind).toBe('solved');
  });

  it('fails on a legal but wrong move and reports the expected move', () => {
    const r = submitMove(startPuzzle(backRank, rules), 'e1e7', rules);
    expect(r.kind).toBe('wrong');
    if (r.kind === 'wrong') expect(r.expected).toBe('e1e8');
    expect(r.state.status).toBe('failed');
  });

  it('ignores illegal moves without failing the puzzle', () => {
    const s = startPuzzle(backRank, rules);
    const r = submitMove(s, 'e1e9', rules);
    expect(r.kind).toBe('illegal');
    expect(r.state).toBe(s);
    expect(submitMove(s, 'a1a2', rules).kind).toBe('illegal');
  });

  it('plays the opponent reply and continues through a multi-move solution', () => {
    let s = startPuzzle(multi, rules);
    const r1 = submitMove(s, 'e7e5', rules);
    expect(r1.kind).toBe('correct');
    if (r1.kind !== 'correct') return;
    expect(r1.reply).toBe('g1f3');
    expect(r1.state.ply).toBe(3);
    expect(r1.state.lastMove).toBe('g1f3');
    s = r1.state;
    const r2 = submitMove(s, 'b8c6', rules);
    expect(r2.kind).toBe('solved');
    expect(r2.state.history).toEqual(['e7e5', 'g1f3', 'b8c6']);
  });

  it('fails on a wrong move later in the sequence', () => {
    const r1 = submitMove(startPuzzle(multi, rules), 'e7e5', rules);
    const r2 = submitMove(r1.state, 'g8f6', rules);
    expect(r2.kind).toBe('wrong');
    if (r2.kind === 'wrong') expect(r2.expected).toBe('b8c6');
  });

  it('does not accept moves after the puzzle has ended', () => {
    const solved = submitMove(startPuzzle(backRank, rules), 'e1e8', rules).state;
    expect(submitMove(solved, 'g1f1', rules).kind).toBe('illegal');
  });

  it('requires the right promotion piece', () => {
    expect(submitMove(startPuzzle(promo, rules), 'b7b8q', rules).kind).toBe('solved');
    expect(submitMove(startPuzzle(promo, rules), 'b7b8n', rules).kind).toBe('wrong');
    expect(submitMove(startPuzzle(underpromo, rules), 'b7b8n', rules).kind).toBe('solved');
    expect(submitMove(startPuzzle(underpromo, rules), 'b7b8q', rules).kind).toBe('wrong');
  });

  it('treats a promotion without a piece as illegal', () => {
    expect(submitMove(startPuzzle(promo, rules), 'b7b8', rules).kind).toBe('illegal');
  });
});

describe('helpers', () => {
  it('gives the next solver move as a hint', () => {
    const s = startPuzzle(multi, rules);
    expect(hint(s)).toBe('e7e5');
    const r = submitMove(s, 'e7e5', rules);
    expect(hint(r.state)).toBe('b8c6');
  });

  it('counts solver moves', () => {
    expect(solverMoveCount(multi)).toBe(2);
    expect(solverMoveCount(backRank)).toBe(1);
  });
});

describe('accepted alternatives', () => {
  it('solves with an accepted first move and still fails on others', () => {
    const fromGame: Puzzle = { ...p(START, ['e2e4', 'e7e5']), accept: ['c7c5'] };
    expect(submitMove(startPuzzle(fromGame, rules), 'c7c5', rules).kind).toBe('solved');
    expect(submitMove(startPuzzle(fromGame, rules), 'e7e5', rules).kind).toBe('solved');
    expect(submitMove(startPuzzle(fromGame, rules), 'a7a6', rules).kind).toBe('wrong');
  });
});
