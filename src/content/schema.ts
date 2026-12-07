/**
 * Variant-agnostic content schema. Everything a "game" offers — levels,
 * content types, curriculum, themes — is described here as data, so another
 * variant (Chess960) or board game can reuse the same app shell and engine.
 */
import type { GameRules } from '../core/game/types';

export type ContentTypeId =
  | 'tactics'
  | 'openings'
  | 'endgames'
  | 'strategy'
  | 'myGames'
  | 'guess'
  | 'visualization'
  | 'rush';

export interface Level {
  id: string;
  label: string;
  minRating: number;
  /** null = open-ended (top band). */
  maxRating: number | null;
  summary: string;
}

export interface ContentTypeDef {
  id: ContentTypeId;
  label: string;
  route: string;
  /** Features not yet built are listed but not scheduled by the plan. */
  enabled: boolean;
  /** Hard cap on this type's share of weekly time. */
  maxShare: number;
}

export type MasteryKind = 'themeRating' | 'srsRetention' | 'endgameConverted' | 'lessonDone';

export interface CurriculumItem {
  id: string;
  type: ContentTypeId;
  title: string;
  /** Relative share of study time within the level. */
  weight: number;
  targets: {
    themeIds?: string[];
    openingIds?: string[];
    endgameIds?: string[];
    conceptIds?: string[];
  };
  mastery: { kind: MasteryKind; threshold: number };
}

export interface Curriculum {
  levelId: string;
  items: CurriculumItem[];
}

export interface ThemeDef {
  id: string;
  label: string;
  description: string;
}

export interface ConceptDef {
  id: string;
  title: string;
  summary: string;
  levelId: string;
}

export interface OpeningDef {
  id: string;
  name: string;
  eco: string;
  color: 'white' | 'black';
  levelIds: string[];
  pgn: string;
}

/**
 * What counts as success in an endgame drill. The user always moves first,
 * as the side to move in the starting position.
 * - mate: checkmate the opponent.
 * - promote: promote a pawn and keep the new piece through the reply.
 * - stopPawn: win or stop every enemy pawn (rule of the square, rook vs pawn).
 * - draw: hold for `holdMoves` moves, or reach a dead draw.
 */
export type EndgameGoal =
  | { kind: 'mate'; maxMoves?: number }
  | { kind: 'promote'; maxMoves?: number }
  | { kind: 'stopPawn'; maxMoves?: number }
  | { kind: 'draw'; holdMoves: number };

export interface EndgameDef {
  id: string;
  title: string;
  description: string;
  goal: EndgameGoal;
  /** Starting positions, user to move. Checked by content tests and scripts/check-endgames.ts. */
  fens: string[];
  /** Shown at the start of the drill. */
  tip?: string;
  /** End the drill early when the engine eval says the result has slipped (default true). */
  evalCheck?: boolean;
}

export interface GameDefinition {
  id: string;
  label: string;
  rules: GameRules;
  levels: Level[];
  contentTypes: ContentTypeDef[];
  curricula: Curriculum[];
  themes: ThemeDef[];
  concepts: ConceptDef[];
  openings: OpeningDef[];
  endgames: EndgameDef[];
}
