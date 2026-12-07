/**
 * Variant-agnostic rules interface. Positions are passed around as FEN strings
 * so callers never hold engine-specific objects. A Chess960 adapter (e.g. on
 * chessops) only needs to implement this interface.
 */
export type Color = 'white' | 'black';

export type DrawReason = 'stalemate' | 'insufficient' | 'fiftyMove';

export interface PlayedMove {
  uci: string;
  san: string;
  fenAfter: string;
}

export interface GameRules {
  readonly variant: string;
  readonly startFen: string;
  turn(fen: string): Color;
  /** Legal moves in UCI notation (e2e4, e7e8q). */
  legalMoves(fen: string): string[];
  /** Map of origin square → destination squares, for board UIs. */
  dests(fen: string): Map<string, string[]>;
  /** Plays a UCI move; returns null if illegal. */
  play(fen: string, uci: string): PlayedMove | null;
  /** Plays a SAN move; returns null if illegal. */
  playSan(fen: string, san: string): PlayedMove | null;
  isCheckmate(fen: string): boolean;
  isCheck(fen: string): boolean;
  isGameOver(fen: string): boolean;
  /** Draw by the position alone (repetition needs the game history, so callers track it). */
  drawReason(fen: string): DrawReason | null;
  /** Material per side in pawn units (P1 N3 B3 R5 Q9), plus the pawn count. */
  material(fen: string): Record<Color, { points: number; pawns: number }>;
  /** FEN without move counters (and without an unusable en-passant square): the key for a position. */
  normalizeFen(fen: string): string;
  /** True if the move from `fen` is a pawn move to the last rank (needs a promotion piece). */
  isPromotion(fen: string, from: string, to: string): boolean;
}
