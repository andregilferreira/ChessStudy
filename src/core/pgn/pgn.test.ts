import { describe, expect, it } from 'vitest';
import { chessRules as rules } from '../game/chessRules';
import { lines, parsePgn, PgnMoveError, resolveGame } from './pgn';

describe('parsePgn', () => {
  it('parses headers, move numbers, comments, NAGs and results', () => {
    const [g] = parsePgn(`[Event "Test"]
[White "A"]

1. e4 {best by test} e5 $1 2. Nf3!? Nc6 3. Bb5 a6 1-0`);
    expect(g.headers.Event).toBe('Test');
    const r = resolveGame(g, rules);
    expect(lines(r.moves)).toEqual([['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']]);
    expect(r.moves[0].comment).toBe('best by test');
  });

  it('builds variations, including nested ones', () => {
    const [g] = parsePgn('1. e4 e5 (1... c5 2. Nf3 (2. Nc3 Nc6) 2... d6) 2. Nf3 *');
    expect(lines(resolveGame(g, rules).moves)).toEqual([
      ['e4', 'e5', 'Nf3'],
      ['e4', 'c5', 'Nf3', 'd6'],
      ['e4', 'c5', 'Nc3', 'Nc6'],
    ]);
  });

  it('handles a variation on the first move', () => {
    const [g] = parsePgn('1. e4 (1. d4 d5) 1... e5');
    expect(lines(resolveGame(g, rules).moves)).toEqual([
      ['e4', 'e5'],
      ['d4', 'd5'],
    ]);
  });

  it('splits several games', () => {
    const games = parsePgn('[Event "1"]\n\n1. e4 e5 1-0\n\n[Event "2"]\n\n1. d4 d5 0-1\n');
    expect(games).toHaveLength(2);
    expect(games[1].headers.Event).toBe('2');
  });

  it('accepts castling written with zeros and black move numbers', () => {
    const [g] = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0 4... Nf6');
    expect(lines(resolveGame(g, rules).moves)[0]).toContain('O-O');
  });

  it('starts from a FEN header', () => {
    const [g] = parsePgn('[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 Kd7');
    const r = resolveGame(g, rules);
    expect(r.startFen).toBe('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    expect(r.moves[0].uci).toBe('e2e4');
  });

  it('reports illegal moves with their path', () => {
    const [g] = parsePgn('1. e4 e5 2. Ke3');
    expect(() => resolveGame(g, rules)).toThrow(PgnMoveError);
    try {
      resolveGame(g, rules);
    } catch (e) {
      expect((e as PgnMoveError).path).toEqual(['e4', 'e5']);
    }
  });
});
