import { describe, expect, it } from 'vitest';
import { chessRules as rules } from '../game/chessRules';
import { parsePgn, resolveGame } from '../pgn/pgn';
import { acceptedMoves, lineThrough, mergeResolved, pathTo, repertoireStats, subtreeIds, type MergeContext, type RepNode } from './repertoire';

function ctx(color: 'white' | 'black'): MergeContext {
  let i = 0;
  return { repertoireId: 'r', color, rules, newId: () => `n${++i}` };
}

function build(pgn: string, color: 'white' | 'black', existing: RepNode[] = [], c = ctx(color)) {
  return mergeResolved(existing, resolveGame(parsePgn(pgn)[0], rules).moves, c);
}

describe('repertoire tree', () => {
  it('marks user moves by colour', () => {
    const nodes = build('1. e4 e5 2. Nf3', 'white');
    expect(nodes.map((n) => [n.san, n.isUserMove])).toEqual([
      ['e4', true],
      ['e5', false],
      ['Nf3', true],
    ]);
  });

  it('does not duplicate moves when the same line is merged twice', () => {
    const c = ctx('white');
    const first = build('1. e4 e5 2. Nf3', 'white', [], c);
    const second = build('1. e4 e5 2. Nf3 Nc6 3. Bb5', 'white', first, c);
    expect(second.map((n) => n.san)).toEqual(['Nc6', 'Bb5']);
    expect(second[0].parentId).toBe(first[2].id);
  });

  it('builds the line through a target and continues toward the most urgent card', () => {
    const nodes = build('1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bb5', 'white');
    const byS = (san: string) => nodes.find((n) => n.san === san)!;
    const due: Record<string, number> = { [byS('e4').id]: 100, [byS('Nf3').id]: 100, [byS('Bb5').id]: 50, [byS('d4').id]: 10 };
    const line = lineThrough(nodes, byS('Nf3').id, (id) => due[id]);
    expect(line.map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'd6', 'd4']);
    expect(pathTo(nodes, byS('Bb5').id).map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
  });

  it('accepts every repertoire move stored for a position', () => {
    const nodes = build('1. e4 (1. d4) 1... e5', 'white');
    const startKey = rules.normalizeFen(rules.startFen);
    expect(acceptedMoves(nodes, startKey).sort()).toEqual(['d2d4', 'e2e4']);
  });

  it('collects a subtree and counts stats', () => {
    const nodes = build('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6', 'white');
    expect(repertoireStats(nodes)).toEqual({ userMoves: 3, lines: 2, maxDepth: 4 });
    const c5 = nodes.find((n) => n.san === 'c5')!;
    expect(subtreeIds(nodes, c5.id)).toHaveLength(2);
  });
});

describe('normalizeFen', () => {
  it('drops move counters and unusable en-passant squares', () => {
    const afterE4 = rules.play(rules.startFen, 'e2e4')!.fenAfter;
    expect(rules.normalizeFen(afterE4)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
  });
});
