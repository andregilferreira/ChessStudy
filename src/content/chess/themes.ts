import type { ThemeDef } from '../schema';

/** Tactical themes. Ids match the Lichess puzzle database theme tags. */
export const themes: ThemeDef[] = [
  { id: 'mateIn1', label: 'Mate in 1', description: 'Find the single move that ends the game.' },
  { id: 'mateIn2', label: 'Mate in 2', description: 'A forcing two-move sequence that ends in mate.' },
  { id: 'mateIn3', label: 'Mate in 3', description: 'Three forcing moves to mate; check every defence.' },
  { id: 'mateIn4', label: 'Mate in 4', description: 'Longer mating attacks that need careful calculation.' },
  { id: 'mateIn5', label: 'Mate in 5+', description: 'Long forced mates.' },
  { id: 'hangingPiece', label: 'Hanging piece', description: 'A piece left undefended that can simply be taken.' },
  { id: 'fork', label: 'Fork', description: 'One piece attacks two or more targets at once.' },
  { id: 'pin', label: 'Pin', description: 'A piece cannot move without exposing a more valuable piece behind it.' },
  { id: 'skewer', label: 'Skewer', description: 'A valuable piece is attacked and must move, exposing the piece behind it.' },
  { id: 'discoveredAttack', label: 'Discovered attack', description: 'Moving one piece unmasks an attack by another.' },
  { id: 'doubleCheck', label: 'Double check', description: 'Two pieces give check at once; only a king move helps.' },
  { id: 'backRankMate', label: 'Back-rank mate', description: 'Mate on the first rank against a king boxed in by its own pawns.' },
  { id: 'trappedPiece', label: 'Trapped piece', description: 'A piece with no safe squares can be won.' },
  { id: 'deflection', label: 'Deflection', description: 'Force a defender away from the square or piece it guards.' },
  { id: 'attraction', label: 'Attraction', description: 'Lure a piece, often the king, onto a square where it can be hit.' },
  { id: 'sacrifice', label: 'Sacrifice', description: 'Give up material to gain something bigger.' },
  { id: 'clearance', label: 'Clearance', description: 'Vacate a square or line so another piece can use it.' },
  { id: 'interference', label: 'Interference', description: 'Block the line between a defender and what it defends.' },
  { id: 'xRayAttack', label: 'X-ray attack', description: 'A piece attacks or defends through an enemy piece.' },
  { id: 'intermezzo', label: 'Intermezzo', description: 'An in-between move inserted before the expected recapture.' },
  { id: 'capturingDefender', label: 'Remove the defender', description: 'Capture the piece that is holding the position together.' },
  { id: 'quietMove', label: 'Quiet move', description: 'A move without check or capture that sets up an unstoppable threat.' },
  { id: 'defensiveMove', label: 'Defensive move', description: 'The only move that keeps the position together.' },
  { id: 'zugzwang', label: 'Zugzwang', description: 'The opponent has to move and every move makes things worse.' },
  { id: 'exposedKing', label: 'Exposed king', description: 'Attack a king that has lost its pawn cover.' },
  { id: 'kingsideAttack', label: 'Kingside attack', description: 'Break through on the side where the king has castled.' },
  { id: 'advancedPawn', label: 'Advanced pawn', description: 'A pawn close to promotion decides the game.' },
  { id: 'promotion', label: 'Promotion', description: 'Promote a pawn, often after a forcing sequence.' },
];

export const themeById = new Map(themes.map((t) => [t.id, t]));
