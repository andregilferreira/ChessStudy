import type { ContentTypeDef, Level } from '../schema';

export const levels: Level[] = [
  { id: 'beginner', label: '0–800', minRating: 0, maxRating: 800, summary: 'Rules in practice, not hanging pieces, basic mates.' },
  { id: 'novice', label: '800–1200', minRating: 800, maxRating: 1200, summary: 'Core tactics, sound development, first endgames.' },
  { id: 'intermediate', label: '1200–1600', minRating: 1200, maxRating: 1600, summary: 'Combinations, pawn structure, a real repertoire.' },
  { id: 'advanced', label: '1600–2000', minRating: 1600, maxRating: 2000, summary: 'Quiet moves, planning, theoretical endgames.' },
  { id: 'expert', label: '2000+', minRating: 2000, maxRating: null, summary: 'Deep calculation, prophylaxis, precise technique.' },
];

export function levelForRating(rating: number): Level {
  return levels.find((l) => rating >= l.minRating && (l.maxRating === null || rating < l.maxRating)) ?? levels[0];
}

export const contentTypes: ContentTypeDef[] = [
  { id: 'tactics', label: 'Tactics', route: '/tactics', enabled: true, maxShare: 0.55 },
  { id: 'openings', label: 'Openings', route: '/openings', enabled: true, maxShare: 0.4 },
  { id: 'strategy', label: 'Strategy', route: '/strategy', enabled: true, maxShare: 0.25 },
  { id: 'endgames', label: 'Endgames', route: '/endgames', enabled: true, maxShare: 0.35 },
  { id: 'myGames', label: 'My games', route: '/games', enabled: false, maxShare: 0.25 },
  { id: 'guess', label: 'Guess the move', route: '/guess', enabled: false, maxShare: 0.2 },
  { id: 'visualization', label: 'Visualization', route: '/visualization', enabled: false, maxShare: 0.2 },
  { id: 'rush', label: 'Puzzle Rush', route: '/rush', enabled: false, maxShare: 0.15 },
];
