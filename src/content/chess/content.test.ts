import { describe, expect, it } from 'vitest';
import { parsePgn, resolveGame } from '../../core/pgn/pgn';
import { chessGame } from './index';

const g = chessGame;

describe('chess content config', () => {
  it('has a curriculum for every level', () => {
    for (const l of g.levels) expect(g.curricula.find((c) => c.levelId === l.id), l.id).toBeDefined();
  });

  it('only references themes, openings, endgames and concepts that exist', () => {
    const themes = new Set(g.themes.map((t) => t.id));
    const openings = new Set(g.openings.map((o) => o.id));
    const endgames = new Set(g.endgames.map((e) => e.id));
    const concepts = new Set(g.concepts.map((c) => c.id));
    const types = new Set(g.contentTypes.map((t) => t.id));
    for (const c of g.curricula) {
      for (const item of c.items) {
        expect(types.has(item.type), item.id).toBe(true);
        for (const id of item.targets.themeIds ?? []) expect(themes.has(id), `${item.id}: theme ${id}`).toBe(true);
        for (const id of item.targets.openingIds ?? []) expect(openings.has(id), `${item.id}: opening ${id}`).toBe(true);
        for (const id of item.targets.endgameIds ?? []) expect(endgames.has(id), `${item.id}: endgame ${id}`).toBe(true);
        for (const id of item.targets.conceptIds ?? []) expect(concepts.has(id), `${item.id}: concept ${id}`).toBe(true);
      }
    }
  });

  it('has legal starter repertoires', () => {
    for (const o of g.openings) {
      const games = parsePgn(o.pgn);
      expect(games, o.id).toHaveLength(1);
      expect(() => resolveGame(games[0], g.rules), o.id).not.toThrow();
    }
  });

  it('has legal endgame start positions that are not already over', () => {
    for (const e of g.endgames) {
      expect(e.fens.length, e.id).toBeGreaterThan(0);
      for (const fen of e.fens) {
        expect(g.rules.legalMoves(fen).length, `${e.id} ${fen}`).toBeGreaterThan(0);
        // The side not to move must not be in check.
        const parts = fen.split(' ');
        parts[1] = parts[1] === 'w' ? 'b' : 'w';
        expect(g.rules.isCheck(parts.join(' ')), `${e.id} ${fen}: opponent in check`).toBe(false);
        expect(g.rules.drawReason(fen), `${e.id} ${fen}`).toBeNull();
      }
    }
  });

  it('has levels that cover all ratings without gaps', () => {
    for (let i = 1; i < g.levels.length; i++) expect(g.levels[i].minRating).toBe(g.levels[i - 1].maxRating);
    expect(g.levels[g.levels.length - 1].maxRating).toBeNull();
  });
});
