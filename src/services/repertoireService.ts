import type { OpeningDef } from '../content/schema';
import type { Color, GameRules } from '../core/game/types';
import { addMove, mergeResolved, subtreeIds, type RepNode } from '../core/openings/repertoire';
import { parsePgn, PgnMoveError, resolveGame } from '../core/pgn/pgn';
import type { Scheduler } from '../core/srs/types';
import type { Repertoire } from '../data/models';
import type { Repos } from '../data/repositories/types';

export interface ImportResult {
  games: number;
  added: number;
  errors: string[];
}

const newId = () => crypto.randomUUID();

export function createRepertoireService(repos: Repos, rules: GameRules, scheduler: Scheduler) {
  const newState = (t: number) => scheduler.newState(t);

  return {
    /** Merge every game in a PGN text into a repertoire. Games that fail to parse are reported, not fatal. */
    async importPgn(rep: Repertoire, pgnText: string): Promise<ImportResult> {
      const result: ImportResult = { games: 0, added: 0, errors: [] };
      let games;
      try {
        games = parsePgn(pgnText);
      } catch (e) {
        result.errors.push(e instanceof Error ? e.message : String(e));
        return result;
      }
      let existing: RepNode[] = await repos.repertoires.nodes(rep.id);
      const created: RepNode[] = [];
      games.forEach((g, i) => {
        try {
          const resolved = resolveGame(g, rules);
          if (rules.normalizeFen(resolved.startFen) !== rules.normalizeFen(rep.rootFen)) {
            result.errors.push(`Game ${i + 1}: starts from a different position than this repertoire.`);
            return;
          }
          const fresh = mergeResolved(existing, resolved.moves, { repertoireId: rep.id, color: rep.color, rules, newId });
          existing = [...existing, ...fresh];
          created.push(...fresh);
          result.games++;
        } catch (e) {
          const name = g.headers.White && g.headers.Black ? ` (${g.headers.White} – ${g.headers.Black})` : '';
          result.errors.push(`Game ${i + 1}${name}: ${e instanceof PgnMoveError || e instanceof Error ? e.message : String(e)}`);
        }
      });
      if (created.length) await repos.repertoires.addNodes(created, newState);
      result.added = created.length;
      return result;
    },

    async createFromOpening(def: OpeningDef): Promise<Repertoire> {
      const rep = await repos.repertoires.create({
        name: def.name,
        color: def.color,
        rootFen: rules.startFen,
        variant: rules.variant,
        sourceOpeningId: def.id,
      });
      await this.importPgn(rep, def.pgn);
      return rep;
    },

    async createEmpty(name: string, color: Color): Promise<Repertoire> {
      return repos.repertoires.create({ name, color, rootFen: rules.startFen, variant: rules.variant });
    },

    /** Add one move from the board builder. Returns the (possibly existing) node. */
    async addBoardMove(rep: Repertoire, parentId: string | null, fenBefore: string, uci: string): Promise<RepNode> {
      const existing = await repos.repertoires.nodes(rep.id);
      const { node, created } = addMove(existing, parentId, fenBefore, uci, { repertoireId: rep.id, color: rep.color, rules, newId });
      if (created) await repos.repertoires.addNodes([node], newState);
      return node;
    },

    /** Delete a move and everything after it. */
    async deleteFrom(repertoireId: string, nodeId: string) {
      const nodes = await repos.repertoires.nodes(repertoireId);
      await repos.repertoires.removeNodes(subtreeIds(nodes, nodeId));
    },
  };
}

export type RepertoireService = ReturnType<typeof createRepertoireService>;
