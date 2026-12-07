import type { EndgameDef } from '../schema';

/**
 * Essential endgames. Every start position has the user to move and is
 * checked for legality by content.test.ts and for the expected result
 * by scripts/check-endgames.ts (Stockfish).
 */
export const endgames: EndgameDef[] = [
  {
    id: 'kqk',
    title: 'King and queen vs king',
    description: 'Box the king in with the queen, bring your king, then mate on the edge without stalemating.',
    goal: { kind: 'mate', maxMoves: 20 },
    tip: 'Shrink the box with knight-move queen jumps; check the king has a move before every quiet queen move.',
    fens: ['8/8/8/4k3/8/8/8/4K2Q w - - 0 1', '8/8/3k4/8/8/8/1Q6/K7 w - - 0 1', '8/8/8/8/2k5/8/8/Q3K3 w - - 0 1'],
  },
  {
    id: 'krk',
    title: 'King and rook vs king',
    description: 'Use the rook to cut the king off rank by rank while your king takes the opposition.',
    goal: { kind: 'mate', maxMoves: 32 },
    tip: 'Cut the king off with the rook, bring your king opposite theirs, then check to push them back a rank.',
    fens: ['8/8/8/4k3/8/8/8/R3K3 w - - 0 1', '8/8/3k4/8/8/8/8/4K2R w - - 0 1', '8/8/8/3k4/8/8/6K1/7R w - - 0 1'],
  },
  {
    id: 'kpk-rule-of-square',
    title: 'Rule of the square',
    description: 'Can the king catch a passed pawn? Draw the square from the pawn to the promotion rank.',
    goal: { kind: 'stopPawn', maxMoves: 10 },
    tip: 'Step into the square of the pawn now — one tempo late and it promotes.',
    fens: ['7k/8/8/p7/5K2/8/8/8 w - - 0 1', '8/8/8/8/1p6/8/8/5K1k w - - 0 1', '8/8/8/8/K7/7P/2k5/8 b - - 0 1'],
  },
  {
    id: 'opposition',
    title: 'King opposition',
    description: 'Kings facing each other with one square between: the side not to move holds the key squares.',
    goal: { kind: 'promote', maxMoves: 20 },
    tip: 'Take the opposition, or use a spare pawn move to hand it to the defender.',
    fens: ['8/8/4k3/8/4K3/8/4P3/8 w - - 0 1', '8/4k3/8/8/4K3/8/4P3/8 w - - 0 1', '8/8/3k4/8/2K5/8/3P4/8 w - - 0 1'],
  },
  {
    id: 'kpk-key-squares',
    title: 'Key squares in king and pawn',
    description: 'Reach the key squares in front of the pawn and promotion follows by force.',
    goal: { kind: 'promote', maxMoves: 15 },
    tip: 'Lead with the king: get it onto a key square two ranks in front of the pawn before pushing.',
    fens: ['3k4/8/3K4/8/3P4/8/8/8 w - - 0 1', '8/8/4k3/8/8/2K5/3P4/8 w - - 0 1'],
  },
  {
    id: 'lucena',
    title: 'Lucena position',
    description: 'Win rook and pawn vs rook by building a bridge with your rook to shelter the king.',
    goal: { kind: 'promote', maxMoves: 20 },
    tip: 'Check the defending king one file further away, bring your rook to the fourth rank, then walk out and block checks with it.',
    fens: ['1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', '6K1/4k1P1/8/8/8/8/7r/5R2 w - - 0 1'],
  },
  {
    id: 'philidor',
    title: 'Philidor position',
    description: 'Hold rook vs rook and pawn: keep the rook on the third rank, then check from behind once the pawn advances.',
    goal: { kind: 'draw', holdMoves: 15 },
    tip: 'Keep your rook on your third rank. The moment the pawn steps onto it, swing the rook behind and check.',
    fens: ['4k3/8/r7/4PK2/8/8/8/1R6 b - - 0 1', '3k4/8/1r6/3PK3/8/8/8/7R b - - 0 1', '4r3/8/8/8/4pk2/R7/8/4K3 w - - 0 1'],
  },
  {
    id: 'rook-vs-pawn',
    title: 'Rook vs pawn',
    description: 'Count tempi: can your king and rook stop the pawn before the enemy king supports it?',
    goal: { kind: 'stopPawn', maxMoves: 20 },
    tip: 'Bring your king toward the pawn first; the rook can wait behind it.',
    fens: ['8/8/8/8/8/2kp4/8/4K2R w - - 0 1', '8/8/8/8/1kp5/8/8/6KR w - - 0 1', '8/8/8/8/2k5/2p5/8/5K1R w - - 0 1'],
  },
  {
    id: 'vancura',
    title: 'Vancura position',
    description: 'Hold rook and rook-pawn vs rook by attacking the pawn from the side.',
    goal: { kind: 'draw', holdMoves: 15 },
    tip: 'Attack the pawn from the side so the enemy rook stays tied to it, and keep your king near the corner.',
    fens: ['R7/6k1/P4r2/8/8/8/4K3/8 b - - 0 1', 'R7/6k1/P2r4/8/8/8/2K5/8 b - - 0 1'],
  },
  {
    id: 'triangulation',
    title: 'Triangulation',
    description: 'Lose a tempo with a three-move king manoeuvre to pass the move to the opponent.',
    goal: { kind: 'promote', maxMoves: 30 },
    tip: 'You are in zugzwang against yourself: walk your king in a triangle so the same position arises with the opponent to move.',
    fens: ['8/8/8/3k4/2pP4/2P1K3/8/8 w - - 0 1', '8/8/8/2k5/1pP5/1P1K4/8/8 w - - 0 1', '8/2k5/2p5/2PK4/8/8/8/8 w - - 0 1'],
  },
  {
    id: 'bishop-knight-mate',
    title: 'Bishop and knight mate',
    description: "Drive the king to a corner of your bishop's colour and mate.",
    goal: { kind: 'mate', maxMoves: 50 },
    // The lite engine scores this known win at only about +2, so its eval is not used to end the drill.
    evalCheck: false,
    tip: 'Mate only happens in a corner of the bishop’s colour. Herd the king there with king and knight; the bishop takes away the diagonal escapes.',
    fens: ['8/8/8/4k3/8/8/8/2B1KN2 w - - 0 1', '8/8/3k4/8/8/8/8/4KBN1 w - - 0 1'],
  },
];
