import type { ConceptDef } from '../schema';

export const concepts: ConceptDef[] = [
  // 0–800
  { id: 'piece-values', levelId: 'beginner', title: 'Piece values', summary: 'Pawn 1, knight and bishop 3, rook 5, queen 9. Count before you trade; do not give a rook for a knight without a clear reason.' },
  { id: 'develop', levelId: 'beginner', title: 'Develop your pieces', summary: 'Bring knights and bishops out before moving the same piece twice or launching the queen. Every opening move should add a piece to the game.' },
  { id: 'center', levelId: 'beginner', title: 'Control the centre', summary: 'Pawns and pieces aimed at e4, d4, e5 and d5 give your pieces more squares and cramp the opponent.' },
  { id: 'castle-early', levelId: 'beginner', title: 'Castle early', summary: 'Tuck the king away and connect the rooks, usually within the first ten moves. A king in the centre is a target once lines open.' },
  { id: 'blunder-check', levelId: 'beginner', title: 'Checks, captures, threats', summary: "Before each move, list the opponent's checks, captures and threats, then your own. Most games below 1200 are decided by a piece left hanging." },
  // 800–1200
  { id: 'open-files', levelId: 'novice', title: 'Rooks on open files', summary: 'A rook belongs on a file without pawns. Doubling rooks there, or reaching the seventh rank, often wins material.' },
  { id: 'outposts', levelId: 'novice', title: 'Outposts', summary: 'A square that enemy pawns can never attack, protected by your pawn, is an ideal home for a knight.' },
  { id: 'pawn-weaknesses', levelId: 'novice', title: 'Pawn weaknesses', summary: 'Isolated, doubled and backward pawns are hard to defend. Fix them with a piece in front and attack them with several pieces.' },
  { id: 'trade-when-ahead', levelId: 'novice', title: 'Trade when ahead', summary: 'With extra material, exchange pieces, not pawns. Fewer pieces means fewer chances for the opponent to fight back.' },
  { id: 'piece-activity', levelId: 'novice', title: 'Improve your worst piece', summary: 'When there is no tactic, find your least active piece and give it a better square.' },
  // 1200–1600
  { id: 'pawn-breaks', levelId: 'intermediate', title: 'Pawn breaks', summary: "A pawn move that challenges the opponent's chain opens lines for your pieces. Prepare it, then play it when your pieces are ready." },
  { id: 'minority-attack', levelId: 'intermediate', title: 'Minority attack', summary: 'Advance fewer pawns against more on one wing (as in the Carlsbad structure) to leave the opponent with a weak pawn.' },
  { id: 'good-bad-bishop', levelId: 'intermediate', title: 'Good and bad bishops', summary: 'A bishop hemmed in by its own pawns on its colour is bad. Trade it, or put your pawns on the other colour.' },
  { id: 'prophylaxis', levelId: 'intermediate', title: 'Prophylaxis', summary: 'Ask what your opponent wants to do, then stop it before pursuing your own plan.' },
  { id: 'two-weaknesses', levelId: 'intermediate', title: 'Principle of two weaknesses', summary: 'One weakness can usually be defended. Create a second one far away and the defence breaks.' },
  // 1600–2000
  { id: 'imbalances', levelId: 'advanced', title: 'Imbalances', summary: 'Compare material, structure, piece quality, space, development and king safety. Your plan comes from the differences.' },
  { id: 'exchange-sac', levelId: 'advanced', title: 'Exchange sacrifice', summary: 'Giving a rook for a minor piece can be right when it wrecks the structure or leaves a dominant piece behind.' },
  { id: 'space', levelId: 'advanced', title: 'Using a space advantage', summary: 'With more space, avoid trades: the cramped side needs exchanges to breathe. Manoeuvre behind your pawns and switch wings.' },
  { id: 'iqp', levelId: 'advanced', title: 'Isolated queen pawn', summary: 'The side with the IQP wants activity and a kingside attack; the other side wants trades and to blockade the square in front.' },
  { id: 'convert-advantage', levelId: 'advanced', title: 'Converting an advantage', summary: 'Remove counterplay first, then advance step by step. Simplify into an endgame you know is won.' },
  // 2000+
  { id: 'dynamic-vs-static', levelId: 'expert', title: 'Dynamic vs static factors', summary: 'Initiative and activity fade; structure and material last. Know which one you are playing for and how long it lasts.' },
  { id: 'opposite-bishops', levelId: 'expert', title: 'Opposite-coloured bishops', summary: 'Drawish in endings, but in the middlegame the attacker effectively has an extra piece on squares the defender cannot cover.' },
  { id: 'deep-prophylaxis', levelId: 'expert', title: 'Deep prophylaxis', summary: "Restrict the opponent's whole plan, not just the next threat, by placing pieces and pawns against their ideal set-up." },
  { id: 'endgame-transition', levelId: 'expert', title: 'Choosing the endgame', summary: 'The decision to trade into an endgame is often the decisive one. Evaluate the ending before you simplify.' },
  { id: 'candidate-moves', levelId: 'expert', title: 'Candidate moves', summary: 'List all serious moves first, then calculate each one once, in order. It stops you analysing the same line twice and missing the quiet move.' },
];
