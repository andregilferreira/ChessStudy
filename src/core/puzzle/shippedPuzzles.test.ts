/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chessRules as rules } from '../game/chessRules';
import { startPuzzle, submitMove, type Puzzle } from './puzzleChecker';

const CORE = join(import.meta.dirname, '../../../public/puzzles/core');
type Row = [string, string, string, number, string];

/** Every Nth puzzle from every shipped core shard. */
function sample(step: number): Puzzle[] {
  const out: Puzzle[] = [];
  for (const theme of readdirSync(CORE)) {
    for (const file of readdirSync(join(CORE, theme))) {
      const rows = JSON.parse(readFileSync(join(CORE, theme, file), 'utf8')) as Row[];
      rows.forEach((r, i) => {
        if (i % step === 0) out.push({ id: r[0], fen: r[1], moves: r[2].split(' '), rating: r[3], themes: r[4].split(' ') });
      });
    }
  }
  return out;
}

describe.skipIf(!existsSync(CORE))('shipped Lichess puzzles', () => {
  it('can all be solved by playing their solution through the checker', () => {
    const puzzles = sample(25);
    expect(puzzles.length).toBeGreaterThan(1000);
    for (const p of puzzles) {
      let state = startPuzzle(p, rules);
      for (let ply = 1; ply < p.moves.length; ply += 2) {
        const r = submitMove(state, p.moves[ply], rules);
        expect(['correct', 'solved'], `${p.id} ply ${ply}`).toContain(r.kind);
        state = r.state;
        if (r.kind === 'solved') break;
      }
      expect(state.status, p.id).toBe('solved');
    }
    // CPU-heavy: allow for parallel test files on a busy machine.
  }, 30_000);
});
