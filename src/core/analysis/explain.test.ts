import { DEFAULT_POSITION } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { explainMove, formatLine, positionWords } from './explain';

describe('explainMove', () => {
  it('explains a piece left en prise, and the quiet alternative', () => {
    const e = explainMove({
      fenBefore: '6k1/8/7p/8/8/5N2/8/6K1 w - - 0 1',
      played: 'f3g5',
      bestPv: ['g1f2', 'g8f7'],
      refutationPv: ['h6g5'],
      before: 55,
      after: 10,
    });
    expect(e.whyBad.join(' ')).toMatch(/After hxg5 you lose a knight/);
    expect(e.whyBad.join(' ')).toMatch(/On g5 your knight can be taken/);
    expect(e.refutationLine).toBe('1… hxg5');
  });

  it('names a knight fork', () => {
    const e = explainMove({
      fenBefore: '4k3/8/8/8/1n6/8/7P/R3K3 w - - 0 1',
      played: 'h2h3',
      bestPv: ['e1d2'],
      refutationPv: ['b4c2', 'e1d1', 'c2a1'],
      before: 60,
      after: 20,
    });
    const bad = e.whyBad.join(' ');
    expect(bad).toMatch(/Nc2\+ forks your king and your rook/);
    expect(bad).toMatch(/you lose a rook/);
  });

  it('calls out a back-rank mate', () => {
    const e = explainMove({
      fenBefore: '4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      played: 'd1d3',
      bestPv: ['g1f1'],
      refutationPv: ['e8e1'],
      before: 50,
      after: 0,
      afterEval: { mate: 1 },
    });
    expect(e.whyBad[0]).toBe('It allows a back-rank mate in 1: Re1#.');
  });

  it('points out a missed free piece', () => {
    const e = explainMove({
      fenBefore: '4k3/8/8/3n4/8/8/P7/3QK3 w - - 0 1',
      played: 'a2a3',
      bestPv: ['d1d5', 'e8e7'],
      refutationPv: ['d5f6'],
      before: 95,
      after: 50,
    });
    expect(e.whyBad.join(' ')).toMatch(/You missed Qxd5, which wins a knight/);
    expect(e.whyBest[0]).toMatch(/^Qxd5 wins a knight/);
  });

  it('describes a developing rook move that adds pressure on a pawn', () => {
    const e = explainMove({
      fenBefore: 'k7/8/8/4p3/8/2N5/8/R5K1 w - - 0 1',
      played: 'g1h2',
      bestPv: ['a1e1', 'a8b7'],
      refutationPv: ['a8b7'],
      before: 80,
      after: 65,
    });
    expect(e.whyBest[0]).toMatch(/^Re1 attacks the undefended e5 pawn and puts the rook on the half-open e-file\./);
  });

  it('falls back to plain words for a quiet slip, without inventing tactics', () => {
    const e = explainMove({
      fenBefore: DEFAULT_POSITION,
      played: 'a2a3',
      bestPv: ['e2e4', 'e7e5'],
      refutationPv: ['e7e5'],
      before: 56,
      after: 50,
    });
    expect(e.whyBad).toEqual(['After e5, your position goes from slightly better to about equal.']);
    expect(e.whyBest[0]).toBe('e4 takes the centre.');
    expect(e.bestLine).toBe('1. e4 e5');
  });
});

describe('helpers', () => {
  it('formats lines with move numbers', () => {
    expect(formatLine('4k3/8/8/8/8/8/8/4K3 b - - 0 15', ['Kd7', 'Kd2', 'Kc6'])).toBe('15… Kd7 16. Kd2 Kc6');
  });
  it('puts winning chances into words', () => {
    expect(positionWords(90)).toBe('winning');
    expect(positionWords(50)).toBe('about equal');
    expect(positionWords(5)).toBe('losing');
  });
});
