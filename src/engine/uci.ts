/**
 * Pure helpers for the UCI protocol, kept separate from the worker plumbing so
 * they can be unit-tested.
 */

/** Engine score from the side to move's point of view. */
export type Score = { cp: number } | { mate: number };

export interface InfoLine {
  depth: number;
  multipv: number;
  score: Score;
  pv: string[];
  /** Score is only a bound (search not finished at this depth). */
  bound?: 'lower' | 'upper';
}

/** Parses an `info` line that carries a score; other info lines return null. */
export function parseInfo(line: string): InfoLine | null {
  if (!line.startsWith('info ')) return null;
  const t = line.split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let score: Score | null = null;
  let bound: InfoLine['bound'];
  let pv: string[] = [];
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth':
        depth = Number(t[++i]);
        break;
      case 'multipv':
        multipv = Number(t[++i]);
        break;
      case 'score': {
        const kind = t[++i];
        const val = Number(t[++i]);
        score = kind === 'mate' ? { mate: val } : { cp: val };
        if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') bound = t[++i] === 'lowerbound' ? 'lower' : 'upper';
        break;
      }
      case 'pv':
        pv = t.slice(i + 1).filter(Boolean);
        i = t.length;
        break;
    }
  }
  if (!score) return null;
  return { depth, multipv, score, pv, ...(bound ? { bound } : {}) };
}

/** `bestmove e2e4 ponder e7e5` → "e2e4"; `bestmove (none)` → null. */
export function parseBestMove(line: string): string | null | undefined {
  if (!line.startsWith('bestmove')) return undefined;
  const m = line.split(/\s+/)[1];
  return !m || m === '(none)' || m === '0000' ? null : m;
}

/** Flip a score to the other side's point of view. */
export function negate(s: Score): Score {
  return 'mate' in s ? { mate: -s.mate } : { cp: -s.cp };
}

/** Score in pawns for comparisons; mates become ±1000 minus the distance. */
export function toPawns(s: Score): number {
  if ('mate' in s) {
    if (s.mate === 0) return -1000; // side to move is mated
    return s.mate > 0 ? 1000 - s.mate : -1000 - s.mate;
  }
  return s.cp / 100;
}

export function formatScore(s: Score): string {
  if ('mate' in s) return s.mate === 0 ? '#' : s.mate > 0 ? `#${s.mate}` : `#-${-s.mate}`;
  const p = s.cp / 100;
  return (p > 0 ? '+' : '') + p.toFixed(2);
}
