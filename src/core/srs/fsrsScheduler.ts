import { createEmptyCard, fsrs, Rating, type Card, type Grade as FsrsGrade, type State } from 'ts-fsrs';
import type { Grade, Scheduler, SrsPhase, SrsState } from './types';

const GRADE: Record<Grade, FsrsGrade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

function toCard(s: SrsState): Card {
  return {
    due: new Date(s.due),
    stability: s.stability,
    difficulty: s.difficulty,
    scheduled_days: s.scheduledDays,
    learning_steps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    state: s.phase as State,
    last_review: s.lastReview !== undefined ? new Date(s.lastReview) : undefined,
  };
}

function fromCard(c: Card): SrsState {
  return {
    due: c.due.getTime(),
    stability: c.stability,
    difficulty: c.difficulty,
    reps: c.reps,
    lapses: c.lapses,
    phase: c.state as SrsPhase,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    lastReview: c.last_review ? c.last_review.getTime() : undefined,
  };
}

export interface FsrsOptions {
  /** Target probability of recalling a card when it comes due (0.7–0.97). */
  requestRetention?: number;
  maximumIntervalDays?: number;
  /** Fuzz spreads due dates; off in tests for determinism. */
  enableFuzz?: boolean;
}

export function createFsrsScheduler(opts: FsrsOptions = {}): Scheduler {
  const engine = fsrs({
    request_retention: opts.requestRetention ?? 0.9,
    maximum_interval: opts.maximumIntervalDays ?? 365,
    enable_fuzz: opts.enableFuzz ?? true,
  });
  return {
    id: 'fsrs',
    newState(now) {
      return fromCard(createEmptyCard(new Date(now)));
    },
    review(state, grade, now) {
      return fromCard(engine.next(toCard(state), new Date(now), GRADE[grade]).card);
    },
  };
}
