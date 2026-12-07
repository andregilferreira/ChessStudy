import type { GameRules } from '../game/types';

/** A move in a PGN move tree. Children are the continuations; the first child is the main line. */
export interface PgnNode {
  san: string;
  comment?: string;
  children: PgnNode[];
}

export interface PgnGame {
  headers: Record<string, string>;
  /** First moves of the game (main line first, then variations). */
  moves: PgnNode[];
}

/** A PGN node resolved against the rules: legal, with UCI and positions. */
export interface ResolvedNode {
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  comment?: string;
  children: ResolvedNode[];
}

type Token =
  | { t: 'header'; key: string; value: string }
  | { t: 'move'; san: string }
  | { t: 'comment'; text: string }
  | { t: 'open' }
  | { t: 'close' }
  | { t: 'result' };

const RESULT = /^(1-0|0-1|1\/2-1\/2|\*)$/;

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (/\s/.test(c)) {
      i++;
    } else if (c === '[') {
      const end = text.indexOf(']', i);
      const body = text.slice(i + 1, end === -1 ? n : end);
      const m = /^\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*$/.exec(body);
      if (m) tokens.push({ t: 'header', key: m[1], value: m[2].replace(/\\(.)/g, '$1') });
      i = end === -1 ? n : end + 1;
    } else if (c === '{') {
      const end = text.indexOf('}', i);
      tokens.push({ t: 'comment', text: text.slice(i + 1, end === -1 ? n : end).trim() });
      i = end === -1 ? n : end + 1;
    } else if (c === ';') {
      const end = text.indexOf('\n', i);
      tokens.push({ t: 'comment', text: text.slice(i + 1, end === -1 ? n : end).trim() });
      i = end === -1 ? n : end + 1;
    } else if (c === '(') {
      tokens.push({ t: 'open' });
      i++;
    } else if (c === ')') {
      tokens.push({ t: 'close' });
      i++;
    } else if (c === '%' && (i === 0 || text[i - 1] === '\n')) {
      // Escape line.
      const end = text.indexOf('\n', i);
      i = end === -1 ? n : end + 1;
    } else {
      let j = i;
      while (j < n && !/[\s(){};[\]]/.test(text[j])) j++;
      const word = text.slice(i, j);
      i = j;
      if (RESULT.test(word)) {
        tokens.push({ t: 'result' });
        continue;
      }
      if (word.startsWith('$')) continue; // NAG
      // Strip move numbers ("12." / "12..." / "12...Nf3") and annotation glyphs.
      const san = word
        .replace(/^\d+\.+/, '')
        .replace(/[!?]+$/, '')
        .replace(/^\.+/, '')
        .replace(/^0-0-0/, 'O-O-O')
        .replace(/^0-0/, 'O-O');
      if (san && !/^\d+$/.test(san)) tokens.push({ t: 'move', san });
    }
  }
  return tokens;
}

/** Parse one or more games from PGN text into move trees (no legality check). */
export function parsePgn(text: string): PgnGame[] {
  const games: PgnGame[] = [];
  const tokens = tokenize(text);

  let game: PgnGame | null = null;
  const root: { children: PgnNode[] } = { children: [] };
  // `parent` receives the next move; `last` is the most recent move (variations branch from its parent).
  let parent: { children: PgnNode[] } = root;
  let last: PgnNode | null = null;
  const stack: { parent: { children: PgnNode[] }; last: PgnNode | null }[] = [];

  const finish = () => {
    if (game && (game.moves.length > 0 || Object.keys(game.headers).length > 0)) games.push(game);
    game = null;
    root.children = [];
    parent = root;
    last = null;
    stack.length = 0;
  };
  const ensureGame = (): PgnGame => {
    if (!game) {
      game = { headers: {}, moves: [] };
      root.children = game.moves;
    }
    return game;
  };

  for (const tok of tokens) {
    switch (tok.t) {
      case 'header': {
        // A header after moves starts a new game.
        if (game && (game as PgnGame).moves.length > 0) finish();
        ensureGame().headers[tok.key] = tok.value;
        break;
      }
      case 'move': {
        ensureGame();
        const node: PgnNode = { san: tok.san, children: [] };
        parent.children.push(node);
        // The move after this one is its child.
        last = node;
        parent = node;
        break;
      }
      case 'comment': {
        if (last) last.comment = last.comment ? `${last.comment} ${tok.text}` : tok.text;
        break;
      }
      case 'open': {
        // A variation is an alternative to `last`: its first move is a sibling of `last`.
        stack.push({ parent, last });
        parent = last ? findParent(root, last) ?? root : root;
        last = null;
        break;
      }
      case 'close': {
        const s = stack.pop();
        if (s) {
          parent = s.parent;
          last = s.last;
        }
        break;
      }
      case 'result': {
        if (stack.length === 0) finish();
        break;
      }
    }
  }
  finish();
  return games;
}

function findParent(root: { children: PgnNode[] }, target: PgnNode): { children: PgnNode[] } | null {
  const todo: { children: PgnNode[] }[] = [root];
  while (todo.length) {
    const p = todo.pop()!;
    for (const c of p.children) {
      if (c === target) return p;
      todo.push(c);
    }
  }
  return null;
}

export class PgnMoveError extends Error {
  constructor(
    public readonly san: string,
    public readonly fen: string,
    public readonly path: string[],
  ) {
    super(`Illegal move ${san} after ${path.length ? path.join(' ') : 'the start'}`);
  }
}

/** Resolve a game's SAN tree into legal moves with UCI and FENs. Throws PgnMoveError on an illegal move. */
export function resolveGame(game: PgnGame, rules: GameRules): { startFen: string; moves: ResolvedNode[] } {
  const startFen = game.headers.FEN ?? rules.startFen;
  const walk = (nodes: PgnNode[], fen: string, path: string[]): ResolvedNode[] =>
    nodes.map((n) => {
      const played = rules.playSan(fen, n.san);
      if (!played) throw new PgnMoveError(n.san, fen, path);
      return {
        san: played.san,
        uci: played.uci,
        fenBefore: fen,
        fenAfter: played.fenAfter,
        comment: n.comment,
        children: walk(n.children, played.fenAfter, [...path, played.san]),
      };
    });
  return { startFen, moves: walk(game.moves, startFen, []) };
}

/** All root-to-leaf lines of a resolved tree, as SAN arrays. */
export function lines(nodes: ResolvedNode[]): string[][] {
  const out: string[][] = [];
  const walk = (ns: ResolvedNode[], path: string[]) => {
    for (const n of ns) {
      const p = [...path, n.san];
      if (n.children.length === 0) out.push(p);
      else walk(n.children, p);
    }
  };
  walk(nodes, []);
  return out;
}
