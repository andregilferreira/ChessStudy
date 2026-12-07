import type { Grade, Scheduler } from './types';

const DAY = 86_400_000;
const MIN = 60_000;
const QUALITY: Record<Grade, number> = { again: 1, hard: 3, good: 4, easy: 5 };

/**
 * Classic SM-2, mapped onto the shared SrsState. `difficulty` holds the ease
 * factor and `stability` the current interval in days. Offered as an
 * alternative to FSRS behind the same Scheduler interface.
 */
export function createSm2Scheduler(): Scheduler {
  return {
    id: 'sm2',
    newState(now) {
      return {
        due: now,
        stability: 0,
        difficulty: 2.5,
        reps: 0,
        lapses: 0,
        phase: 0,
        scheduledDays: 0,
        learningSteps: 0,
      };
    },
    review(s, grade, now) {
      const q = QUALITY[grade];
      let ease = s.difficulty + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
      ease = Math.max(1.3, ease);
      if (q < 3) {
        // Lapse: relearn in 10 minutes, interval resets.
        return {
          ...s,
          difficulty: ease,
          stability: 0,
          reps: 0,
          lapses: s.lapses + (s.phase === 2 ? 1 : 0),
          phase: s.phase === 0 || s.phase === 1 ? 1 : 3,
          scheduledDays: 0,
          due: now + 10 * MIN,
          lastReview: now,
        };
      }
      const reps = s.reps + 1;
      let interval: number;
      if (reps === 1) interval = 1;
      else if (reps === 2) interval = 6;
      else interval = Math.round(s.stability * ease);
      if (grade === 'hard') interval = Math.max(1, Math.round(interval * 0.8));
      return {
        ...s,
        difficulty: ease,
        stability: interval,
        reps,
        phase: 2,
        scheduledDays: interval,
        due: now + interval * DAY,
        lastReview: now,
      };
    },
  };
}
