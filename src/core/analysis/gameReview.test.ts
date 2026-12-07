import { describe, expect, it } from 'vitest';
import { chessRules as rules } from '../game/chessRules';
import { classify, gameId, guessUserColor, puzzlesFrom, reviewMoves, whiteCurve, winPercent, type PositionEval } from './gameReview';

/** Resolve SAN moves from the start into the shape the review expects. */
function play(sans: string[]) {
  let fen = rules.startFen;
  return sans.map((san) => {
    const m = rules.playSan(fen, san)!;
    const out = { san: m.san, uci: m.uci, fenBefore: fen };
    fen = m.fenAfter;
    return out;
  });
}

const pos = (cp: number, ...cands: [string, number][]): PositionEval => ({
  eval: { cp },
  candidates: cands.map(([uci, c]) => ({ uci, eval: { cp: c } })),
});

describe('winPercent', () => {
  it('is 50 at equality, symmetric, and saturates for mates', () => {
    expect(winPercent({ cp: 0 })).toBe(50);
    expect(winPercent({ cp: 300 }) + winPercent({ cp: -300 })).toBeCloseTo(100);
    expect(winPercent({ cp: 300 })).toBeGreaterThan(70);
    expect(winPercent({ mate: 3 })).toBe(100);
    expect(winPercent({ mate: -2 })).toBe(0);
    expect(winPercent({ mate: 0 })).toBe(0);
  });
});

describe('classify', () => {
  it('uses Lichess-style thresholds and never flags the best move', () => {
    expect(classify(40, 'e2e4', 'e2e4')).toBe('best');
    expect(classify(5, 'a', 'b')).toBe('good');
    expect(classify(12, 'a', 'b')).toBe('inaccuracy');
    expect(classify(25, 'a', 'b')).toBe('mistake');
    expect(classify(30, 'a', 'b')).toBe('blunder');
  });
});

describe('reviewMoves and puzzlesFrom', () => {
  // 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6?? 4. Qxf7# — Black is the user and blunders on move 3.
  const moves = play(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']);
  const positions: PositionEval[] = [
    pos(30, ['e2e4', 30]),
    pos(-30, ['e7e5', -30]), // Black to move
    pos(30, ['g1f3', 30]),
    pos(-50, ['b8c6', -50], ['g7g6', -60]), // Black to move: Nc6 is fine
    pos(40, ['f1c4', 40]),
    pos(-40, ['d8e7', -40], ['g7g6', -55], ['d8f6', -200]), // Black to move: Nf6 loses
    { eval: { mate: 1 }, candidates: [{ uci: 'h5f7', eval: { mate: 1 } }] },
    { eval: { mate: 0 }, candidates: [] },
  ];

  it('reviews only the user’s moves and flags the blunder', () => {
    const reviews = reviewMoves(moves, positions, 'black', rules);
    expect(reviews.map((r) => r.ply)).toEqual([1, 3, 5]);
    expect(reviews[0].kind).toBe('best');
    expect(reviews[1].kind).toBe('best');
    const blunder = reviews[2];
    expect(blunder.kind).toBe('blunder');
    expect(blunder.after).toBe(0);
    expect(blunder.best).toBe('d8e7');
    expect(blunder.bestSan).toBe('Qe7');
  });

  it('makes a puzzle from the blunder, set up by the opponent’s previous move, accepting near-equal alternatives', () => {
    const reviews = reviewMoves(moves, positions, 'black', rules);
    const [p] = puzzlesFrom(reviews, moves, positions);
    expect(p.fen).toBe(moves[4].fenBefore);
    expect(p.moves).toEqual(['f1c4', 'd8e7']);
    // g6 is within 5 points of Qe7; Qf6 is far worse.
    expect(p.accept).toEqual(['g7g6']);
    expect(p.played).toBe('g8f6');
  });

  it('gives White’s winning chances per position', () => {
    const curve = whiteCurve(positions, rules.startFen, rules);
    expect(curve).toHaveLength(8);
    expect(curve[0]).toBeGreaterThan(50);
    expect(curve[1]).toBeGreaterThan(50); // Black to move at -30 = White better
    expect(curve[7]).toBe(100); // Black is mated
  });

  it('needs one evaluation per position', () => {
    expect(() => reviewMoves(moves, positions.slice(1), 'black', rules)).toThrow();
  });
});

describe('guessUserColor and gameId', () => {
  it('picks the side that is not an engine', () => {
    expect(guessUserColor({ White: 'Anonymous', Black: 'lichess AI level 3' })).toBe('white');
    expect(guessUserColor({ White: 'Stockfish level 5', Black: 'me' })).toBe('black');
    expect(guessUserColor({})).toBe('white');
  });

  it('is stable and depends on the moves and colour', () => {
    const a = gameId(rules.startFen, ['e4', 'e5'], 'white');
    expect(gameId(rules.startFen, ['e4', 'e5'], 'white')).toBe(a);
    expect(gameId(rules.startFen, ['e4', 'e5'], 'black')).not.toBe(a);
    expect(gameId(rules.startFen, ['d4', 'd5'], 'white')).not.toBe(a);
  });
});
