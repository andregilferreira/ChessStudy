import { chessRules } from '../../core/game/chessRules';
import type { Curriculum, GameDefinition } from '../schema';
import { concepts } from './concepts';
import beginner from './curriculum/beginner.json';
import novice from './curriculum/novice.json';
import intermediate from './curriculum/intermediate.json';
import advanced from './curriculum/advanced.json';
import expert from './curriculum/expert.json';
import { endgames } from './endgames';
import { contentTypes, levels } from './levels';
import { openings } from './openings';
import { themes } from './themes';

export const chessGame: GameDefinition = {
  id: 'chess',
  label: 'Chess',
  rules: chessRules,
  levels,
  contentTypes,
  curricula: [beginner, novice, intermediate, advanced, expert] as Curriculum[],
  themes,
  concepts,
  openings,
  endgames,
};

export { levelForRating } from './levels';
