export type Grade = 'again' | 'hard' | 'good' | 'easy';

/** 0 = new, 1 = learning, 2 = review, 3 = relearning (same numbering as FSRS). */
export type SrsPhase = 0 | 1 | 2 | 3;

/** Plain, serializable scheduling state stored on every card (timestamps in ms). */
export interface SrsState {
  due: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  phase: SrsPhase;
  scheduledDays: number;
  learningSteps: number;
  lastReview?: number;
}

export interface Scheduler {
  readonly id: 'fsrs' | 'sm2';
  newState(now: number): SrsState;
  review(state: SrsState, grade: Grade, now: number): SrsState;
}
