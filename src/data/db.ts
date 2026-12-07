import Dexie, { type EntityTable } from 'dexie';
import type {
  ConceptProgress,
  DailyLog,
  EndgameProgress,
  ImportedGame,
  PlanRecord,
  Profile,
  PuzzleAttempt,
  PuzzleRecord,
  Repertoire,
  RepNodeRecord,
  ReviewLog,
  Setting,
  SrsCard,
  ThemeRating,
} from './models';

/**
 * IndexedDB schema. Only indexed fields are listed; records hold more.
 * Each later stage adds its stores in a new schema version
 * (v2: endgameProgress; v3: importedGames; guessSessions, rushRuns to come).
 */
export class ChessStudyDB extends Dexie {
  profile!: EntityTable<Profile, 'id'>;
  weeklyPlans!: EntityTable<PlanRecord, 'id'>;
  dailyLog!: EntityTable<DailyLog, 'id'>;
  repertoires!: EntityTable<Repertoire, 'id'>;
  repNodes!: EntityTable<RepNodeRecord, 'id'>;
  srsCards!: EntityTable<SrsCard, 'id'>;
  reviewLog!: EntityTable<ReviewLog, 'id'>;
  puzzles!: EntityTable<PuzzleRecord, 'id'>;
  puzzleAttempts!: EntityTable<PuzzleAttempt, 'id'>;
  themeRatings!: EntityTable<ThemeRating, 'id'>;
  concepts!: EntityTable<ConceptProgress, 'id'>;
  settings!: EntityTable<Setting, 'key'>;
  endgameProgress!: EntityTable<EndgameProgress, 'id'>;
  importedGames!: EntityTable<ImportedGame, 'id'>;

  constructor(name = 'chess-study') {
    super(name);
    this.version(1).stores({
      profile: 'id',
      weeklyPlans: 'id, weekStart',
      dailyLog: 'id, date',
      repertoires: 'id, updatedAt',
      repNodes: 'id, repertoireId, parentId, fenKey',
      srsCards: 'id, [kind+due], refId, groupId, due',
      reviewLog: 'id, cardId, ts',
      puzzles: 'id, rating, *themes, source, shard',
      puzzleAttempts: 'id, puzzleId, ts, mode',
      themeRatings: 'id, themeId',
      concepts: 'id, conceptId',
      settings: 'key',
    });
    this.version(2).stores({ endgameProgress: 'id, endgameId' });
    this.version(3).stores({ importedGames: 'id, importedAt' });
  }
}
