import { describe, expect, it } from 'vitest';
import { formatScore, negate, parseBestMove, parseInfo, toPawns } from './uci';

describe('UCI parsing', () => {
  it('parses a centipawn info line with pv', () => {
    const i = parseInfo('info depth 18 seldepth 24 multipv 1 score cp 532 nodes 100 nps 5 time 9 pv e1e2 e8d7 a1a8');
    expect(i).toEqual({ depth: 18, multipv: 1, score: { cp: 532 }, pv: ['e1e2', 'e8d7', 'a1a8'] });
  });

  it('parses mate scores and bounds', () => {
    expect(parseInfo('info depth 9 score mate -3 pv h7h8')?.score).toEqual({ mate: -3 });
    expect(parseInfo('info depth 9 score cp 20 lowerbound pv a2a3')?.bound).toBe('lower');
  });

  it('ignores info lines without a score', () => {
    expect(parseInfo('info string NNUE evaluation enabled')).toBeNull();
    expect(parseInfo('info depth 3 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfo('readyok')).toBeNull();
  });

  it('parses bestmove', () => {
    expect(parseBestMove('bestmove e7e8q ponder d8e8')).toBe('e7e8q');
    expect(parseBestMove('bestmove (none)')).toBeNull();
    expect(parseBestMove('info depth 1')).toBeUndefined();
  });

  it('converts and formats scores', () => {
    expect(negate({ cp: 50 })).toEqual({ cp: -50 });
    expect(negate({ mate: 2 })).toEqual({ mate: -2 });
    expect(toPawns({ cp: 150 })).toBe(1.5);
    expect(toPawns({ mate: 3 })).toBe(997);
    expect(toPawns({ mate: -3 })).toBe(-997);
    expect(toPawns({ mate: 0 })).toBe(-1000);
    expect(formatScore({ cp: 150 })).toBe('+1.50');
    expect(formatScore({ mate: -2 })).toBe('#-2');
  });
});
