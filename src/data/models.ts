import type { ContentTypeId } from '../content/schema';
import type { Color } from '../core/game/types';
import type { MoveReview } from '../core/analysis/gameReview';
import type { RepNode } from '../core/openings/repertoire';
import type { WeeklyPlan } from '../core/plan/types';
import type { SrsState } from '../core/srs/types';

/**
 * Every stored record carries sync metadata so a backend can be added later
 * (last-write-wins on updatedAt, tombstones via deletedAt) without a migration.
 */
export interface SyncMeta {
  id: string;
  updatedAt: number;
  deletedAt?: number;
}

export interface Profile extends SyncMeta {
  currentRating: number;
  targetRating: number;
  minutesPerDay: number;
  preferredColor: Color | 'both';
  preferredOpenings: string[];
  levelId: string;
  variant: string;
  notifyAt?: string;
  lichessUser?: string;
  chesscomUser?: string;
  createdAt: number;
}

export interface PlanRecord extends SyncMeta, WeeklyPlan {}

export interface DailyLog extends SyncMeta {
  /** YYYY-MM-DD in local time; also the id. */
  date: string;
  minutesByType: Partial<Record<ContentTypeId, number>>;
  tasksDone: string[];
  puzzlesSolved: number;
  puzzlesFailed: number;
  reviews: number;
}

export interface Repertoire extends SyncMeta {
  name: string;
  color: Color;
  rootFen: string;
  variant: string;
  sourceOpeningId?: string;
}

export interface RepNodeRecord extends RepNode, SyncMeta {}

export type CardKind = 'repMove' | 'personalPuzzle' | 'endgame';

export interface SrsCard extends SyncMeta {
  kind: CardKind;
  /** Id of the RepNode / puzzle / endgame. */
  refId: string;
  /** Grouping (repertoire id for repertoire cards). */
  groupId?: string;
  srs: SrsState;
  /** Flattened for the [kind+due] index. */
  due: number;
}

export interface ReviewLog extends SyncMeta {
  cardId: string;
  ts: number;
  grade: string;
  elapsedMs: number;
}

export interface PuzzleRecord {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
  source: 'lichess' | 'personal';
  /** Shard the puzzle came from (core/fork/800-1200). */
  shard?: string;
  /** Other first moves that also solve it (personal puzzles). */
  accept?: string[];
  /** Where a personal puzzle came from. */
  origin?: { gameId: string; ply: number; played: string; kind: 'mistake' | 'blunder' };
}

export interface PuzzleAttempt extends SyncMeta {
  puzzleId: string;
  ts: number;
  solved: boolean;
  timeMs: number;
  mode: 'tactics' | 'rush' | 'blindfold' | 'review';
  ratingBefore: number;
  ratingAfter: number;
}

export interface ThemeRating extends SyncMeta {
  /** Theme id, or "global" for the overall puzzle rating. */
  themeId: string;
  rating: number;
  rd: number;
  vol: number;
  attempts: number;
  solved: number;
  /** Downsampled history: at most one point per day. */
  history: { ts: number; rating: number }[];
}

export interface ConceptProgress extends SyncMeta {
  conceptId: string;
  studiedAt: number;
}

export interface EndgameProgress extends SyncMeta {
  endgameId: string;
  attempts: number;
  successes: number;
  /** Successful conversions in a row; a failure resets it. */
  streak: number;
  /** Set once `streak` reaches the mastery threshold; stays set. */
  mastered: boolean;
  /** Fewest moves in a successful attempt. */
  bestMoves?: number;
  lastTs?: number;
}

/** A game the user pasted in, with the engine review of their moves. */
export interface ImportedGame extends SyncMeta {
  pgn: string;
  white: string;
  black: string;
  result: string;
  date?: string;
  opening?: string;
  userColor: Color;
  startFen: string;
  moves: { san: string; uci: string }[];
  /** White's winning chances (0–100) at each position; index 0 = start. */
  whiteWin: number[];
  /** Reviews of the user's moves. */
  reviews: MoveReview[];
  /** Ids of the puzzles made from the user's mistakes. */
  puzzleIds: string[];
  importedAt: number;
}

export interface Setting {
  key: string;
  value: unknown;
}
