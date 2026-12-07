import type { Color, GameRules } from '../game/types';
import type { ResolvedNode } from '../pgn/pgn';

/** One move in a repertoire tree. A user move carries a spaced-repetition card. */
export interface RepNode {
  id: string;
  repertoireId: string;
  parentId: string | null;
  /** Full FEN before the move. */
  fenBefore: string;
  /** Normalized FEN before the move (position key). */
  fenKey: string;
  uci: string;
  san: string;
  /** True if the repertoire's side plays this move. */
  isUserMove: boolean;
  comment?: string;
}

export interface MergeContext {
  repertoireId: string;
  color: Color;
  rules: GameRules;
  newId: () => string;
}

/** Add one move under `parentId`; returns the existing node if the move is already there. */
export function addMove(
  existing: RepNode[],
  parentId: string | null,
  fenBefore: string,
  uci: string,
  ctx: MergeContext,
  comment?: string,
): { node: RepNode; created: boolean } {
  const found = existing.find((n) => n.parentId === parentId && n.uci === uci && n.repertoireId === ctx.repertoireId);
  if (found) return { node: found, created: false };
  const played = ctx.rules.play(fenBefore, uci);
  if (!played) throw new Error(`Illegal move ${uci}`);
  const node: RepNode = {
    id: ctx.newId(),
    repertoireId: ctx.repertoireId,
    parentId,
    fenBefore,
    fenKey: ctx.rules.normalizeFen(fenBefore),
    uci: played.uci,
    san: played.san,
    isUserMove: ctx.rules.turn(fenBefore) === ctx.color,
    comment,
  };
  return { node, created: true };
}

/** Merge a resolved PGN tree into a repertoire. Returns only the nodes that are new. */
export function mergeResolved(existing: RepNode[], moves: ResolvedNode[], ctx: MergeContext): RepNode[] {
  const all = [...existing];
  const created: RepNode[] = [];
  const walk = (ns: ResolvedNode[], parentId: string | null) => {
    for (const m of ns) {
      const { node, created: isNew } = addMove(all, parentId, m.fenBefore, m.uci, ctx, m.comment);
      if (isNew) {
        all.push(node);
        created.push(node);
      }
      walk(m.children, node.id);
    }
  };
  walk(moves, null);
  return created;
}

export function childrenIndex(nodes: RepNode[]): Map<string | null, RepNode[]> {
  const map = new Map<string | null, RepNode[]>();
  for (const n of nodes) {
    const list = map.get(n.parentId);
    if (list) list.push(n);
    else map.set(n.parentId, [n]);
  }
  return map;
}

/** Nodes from the root down to (and including) `id`. */
export function pathTo(nodes: RepNode[], id: string): RepNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const path: RepNode[] = [];
  let cur = byId.get(id);
  while (cur) {
    path.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return path;
}

/**
 * A full line through `targetId`: the path from the root to the target, then
 * continued to a leaf, at each branch following the child whose subtree holds
 * the most urgent card. `dueOf` gives a user move's due time (undefined = no card).
 */
export function lineThrough(nodes: RepNode[], targetId: string, dueOf: (nodeId: string) => number | undefined): RepNode[] {
  const children = childrenIndex(nodes);
  const memo = new Map<string, number>();
  const subtreeMinDue = (n: RepNode): number => {
    const cached = memo.get(n.id);
    if (cached !== undefined) return cached;
    let best = n.isUserMove ? dueOf(n.id) ?? Infinity : Infinity;
    for (const c of children.get(n.id) ?? []) best = Math.min(best, subtreeMinDue(c));
    memo.set(n.id, best);
    return best;
  };
  const line = pathTo(nodes, targetId);
  let cur = line[line.length - 1];
  while (cur) {
    const kids = children.get(cur.id) ?? [];
    if (kids.length === 0) break;
    cur = kids.reduce((a, b) => (subtreeMinDue(b) < subtreeMinDue(a) ? b : a));
    line.push(cur);
  }
  return line;
}

/** Moves accepted at a user position: every user move stored at that position (handles transpositions). */
export function acceptedMoves(nodes: RepNode[], fenKey: string): string[] {
  return [...new Set(nodes.filter((n) => n.isUserMove && n.fenKey === fenKey).map((n) => n.uci))];
}

/** Remove a node and its whole subtree; returns the removed ids. */
export function subtreeIds(nodes: RepNode[], id: string): string[] {
  const children = childrenIndex(nodes);
  const out: string[] = [];
  const todo = [id];
  while (todo.length) {
    const cur = todo.pop()!;
    out.push(cur);
    for (const c of children.get(cur) ?? []) todo.push(c.id);
  }
  return out;
}

export interface RepertoireStats {
  userMoves: number;
  lines: number;
  maxDepth: number;
}

export function repertoireStats(nodes: RepNode[]): RepertoireStats {
  const children = childrenIndex(nodes);
  let lines = 0;
  let maxDepth = 0;
  const walk = (parentId: string | null, depth: number) => {
    const kids = children.get(parentId) ?? [];
    if (kids.length === 0 && parentId !== null) {
      lines++;
      maxDepth = Math.max(maxDepth, depth);
    }
    for (const k of kids) walk(k.id, depth + 1);
  };
  walk(null, 0);
  return { userMoves: nodes.filter((n) => n.isUserMove).length, lines, maxDepth };
}
