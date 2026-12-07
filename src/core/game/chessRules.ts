import { Chess, DEFAULT_POSITION, type Move } from 'chess.js';
import type { Color, GameRules, PlayedMove } from './types';

function load(fen: string): Chess {
  return new Chess(fen);
}

function toUci(m: Move): string {
  return m.from + m.to + (m.promotion ?? '');
}

function parseUci(uci: string): { from: string; to: string; promotion?: string } {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined };
}

function tryMove(fen: string, move: string | { from: string; to: string; promotion?: string }): PlayedMove | null {
  const chess = load(fen);
  try {
    const m = chess.move(move);
    return { uci: toUci(m), san: m.san, fenAfter: chess.fen() };
  } catch {
    return null;
  }
}

function isPromotion(fen: string, from: string, to: string): boolean {
  const piece = load(fen).get(from as never);
  if (!piece || piece.type !== 'p') return false;
  const rank = to[1];
  return (piece.color === 'w' && rank === '8') || (piece.color === 'b' && rank === '1');
}

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Standard chess rules backed by chess.js. */
export const chessRules: GameRules = {
  variant: 'chess',
  startFen: DEFAULT_POSITION,

  turn(fen): Color {
    return fen.split(' ')[1] === 'b' ? 'black' : 'white';
  },

  legalMoves(fen) {
    return load(fen).moves({ verbose: true }).map(toUci);
  },

  dests(fen) {
    const map = new Map<string, string[]>();
    for (const m of load(fen).moves({ verbose: true })) {
      const list = map.get(m.from);
      if (list) {
        if (!list.includes(m.to)) list.push(m.to);
      } else map.set(m.from, [m.to]);
    }
    return map;
  },

  play(fen, uci) {
    const parsed = parseUci(uci);
    // A promotion must name its piece: "e7e8" is not accepted for "e7e8q".
    if (!parsed.promotion && isPromotion(fen, parsed.from, parsed.to)) return null;
    return tryMove(fen, parsed);
  },

  playSan(fen, san) {
    return tryMove(fen, san);
  },

  isCheckmate(fen) {
    return load(fen).isCheckmate();
  },

  isCheck(fen) {
    return load(fen).inCheck();
  },

  isGameOver(fen) {
    return load(fen).isGameOver();
  },

  drawReason(fen) {
    const c = load(fen);
    if (c.isStalemate()) return 'stalemate';
    if (c.isInsufficientMaterial()) return 'insufficient';
    // chess.js counts the fifty-move rule from the FEN's halfmove clock.
    if (Number(fen.split(' ')[4] ?? 0) >= 100) return 'fiftyMove';
    return null;
  },

  material(fen) {
    const out = { white: { points: 0, pawns: 0 }, black: { points: 0, pawns: 0 } };
    for (const ch of fen.split(' ')[0]) {
      const v = VALUES[ch.toLowerCase()];
      if (v === undefined) continue;
      const side = ch === ch.toUpperCase() ? out.white : out.black;
      side.points += v;
      if (ch.toLowerCase() === 'p') side.pawns++;
    }
    return out;
  },

  normalizeFen(fen) {
    const [board, turn, castling, ep] = fen.split(' ');
    let epField = '-';
    if (ep && ep !== '-') {
      // Keep the en-passant square only if an en-passant capture is actually legal,
      // so transposed positions share one key.
      const hasEp = load(fen)
        .moves({ verbose: true })
        .some((m) => m.to === ep && m.piece === 'p' && m.from[0] !== m.to[0]);
      if (hasEp) epField = ep;
    }
    return `${board} ${turn} ${castling || '-'} ${epField}`;
  },

  isPromotion,
};
