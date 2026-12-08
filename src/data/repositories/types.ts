import type { ContentTypeId } from '../../content/schema';
import type { Glicko } from '../../core/rating/glicko2';
import type { Grade, SrsState } from '../../core/srs/types';
import type { MoveReview } from '../../core/analysis/gameReview';
import type {
  CardKind,
  DailyLog,
  EndgameProgress,
  ImportedGame,
  PlanRecord,
  Profile,
  PuzzleAttempt,
  PuzzleRecord,
  Repertoire,
  RepNodeRecord,
  SrsCard,
  ThemeRating,
} from '../models';

/**
 * Storage-agnostic repository interfaces. Features depend only on these;
 * the Dexie implementation is the first backend, and a remote/sync
 * implementation can be swapped in later.
 */
export interface ProfileRepo {
  get(): Promise<Profile | undefined>;
  save(p: Omit<Profile, 'id' | 'updatedAt' | 'createdAt'> & Partial<Pick<Profile, 'createdAt'>>): Promise<Profile>;
}

export interface PlanRepo {
  forWeek(weekStart: string): Promise<PlanRecord | undefined>;
  latestBefore(weekStart: string): Promise<PlanRecord | undefined>;
  save(plan: Omit<PlanRecord, 'id' | 'updatedAt'>): Promise<PlanRecord>;
}

export interface ActivityRepo {
  day(date: string): Promise<DailyLog | undefined>;
  range(from: string, to: string): Promise<DailyLog[]>;
  all(): Promise<DailyLog[]>;
  addMinutes(date: string, type: ContentTypeId, minutes: number): Promise<void>;
  setTaskDone(date: string, taskId: string, done: boolean): Promise<void>;
  countPuzzle(date: string, solved: boolean): Promise<void>;
  countReview(date: string): Promise<void>;
}

export interface RepertoireRepo {
  list(): Promise<Repertoire[]>;
  get(id: string): Promise<Repertoire | undefined>;
  create(r: Omit<Repertoire, 'id' | 'updatedAt'>): Promise<Repertoire>;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
  nodes(repertoireId: string): Promise<RepNodeRecord[]>;
  allNodes(): Promise<RepNodeRecord[]>;
  /** Insert nodes; user moves get a new SRS card due now. */
  addNodes(nodes: Omit<RepNodeRecord, 'updatedAt'>[], srs: (now: number) => SrsState): Promise<void>;
  removeNodes(ids: string[]): Promise<void>;
}

export interface SrsRepo {
  byGroup(groupId: string): Promise<SrsCard[]>;
  byKind(kind: CardKind): Promise<SrsCard[]>;
  dueCount(kind: CardKind, now: number): Promise<number>;
  put(cards: SrsCard[]): Promise<void>;
  logReview(cardId: string, grade: Grade, elapsedMs: number, ts: number): Promise<void>;
}

export interface PuzzleRepo {
  bulkPut(puzzles: PuzzleRecord[]): Promise<void>;
  get(id: string): Promise<PuzzleRecord | undefined>;
  /** Puzzles with `theme` in [min, max], excluding `exclude` ids. */
  find(theme: string, min: number, max: number, exclude: Set<string>, limit: number): Promise<PuzzleRecord[]>;
  attemptedIds(): Promise<Set<string>>;
  recordAttempt(a: Omit<PuzzleAttempt, 'id' | 'updatedAt'>): Promise<void>;
  attempts(sinceTs?: number): Promise<PuzzleAttempt[]>;
  count(): Promise<number>;
}

export interface RatingRepo {
  all(): Promise<ThemeRating[]>;
  get(themeId: string): Promise<ThemeRating | undefined>;
  /** Store a new rating, appending at most one history point per day. */
  update(themeId: string, rating: Glicko, solved: boolean, ts: number): Promise<ThemeRating>;
}

export interface ConceptRepo {
  studied(): Promise<string[]>;
  setStudied(conceptId: string, studied: boolean): Promise<void>;
}

export interface EndgameRepo {
  all(): Promise<EndgameProgress[]>;
  get(endgameId: string): Promise<EndgameProgress | undefined>;
  /** Record one attempt; `masteryStreak` successes in a row mark the endgame mastered. */
  record(endgameId: string, success: boolean, moves: number, ts: number, masteryStreak: number): Promise<EndgameProgress>;
}

export interface GameRepo {
  /** Newest first. */
  list(): Promise<ImportedGame[]>;
  get(id: string): Promise<ImportedGame | undefined>;
  /** Store a reviewed game with its puzzles and their SRS cards, in one transaction. */
  save(game: Omit<ImportedGame, 'updatedAt'>, puzzles: PuzzleRecord[], cards: SrsCard[]): Promise<void>;
  /** Delete a game, its puzzles, their cards and attempts. */
  remove(id: string): Promise<void>;
  /** Patch the review of one move, leaving the game's puzzles and cards alone. */
  updateReview(id: string, ply: number, patch: Partial<MoveReview>): Promise<void>;
}

export interface SettingsRepo {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
}

export interface Repos {
  profile: ProfileRepo;
  plans: PlanRepo;
  activity: ActivityRepo;
  repertoires: RepertoireRepo;
  srs: SrsRepo;
  puzzles: PuzzleRepo;
  ratings: RatingRepo;
  concepts: ConceptRepo;
  settings: SettingsRepo;
  endgames: EndgameRepo;
  games: GameRepo;
}
