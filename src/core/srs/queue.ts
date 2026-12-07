import type { Grade, SrsState } from './types';

export interface Schedulable {
  id: string;
  srs: SrsState;
}

/** Cards due at `now`, most overdue first; ties broken by fewer reps (shakier cards first). */
export function dueCards<T extends Schedulable>(cards: T[], now: number): T[] {
  return cards
    .filter((c) => c.srs.due <= now)
    .sort((a, b) => a.srs.due - b.srs.due || a.srs.reps - b.srs.reps);
}

/**
 * After a mistake, bring the rest of the line forward so it is drilled again soon.
 * Cards already due earlier keep their date. Returns only the cards that changed.
 */
export function pullLineForward<T extends Schedulable>(lineCards: T[], now: number, delayMs = 0): T[] {
  const target = now + delayMs;
  return lineCards
    .filter((c) => c.srs.due > target)
    .map((c) => ({ ...c, srs: { ...c.srs, due: target } }));
}

/** Turn a drill answer into a grade. Slow correct answers count as Hard. */
export function gradeAnswer(correct: boolean, elapsedMs: number, slowMs = 15_000): Grade {
  if (!correct) return 'again';
  return elapsedMs > slowMs ? 'hard' : 'good';
}

/** Share of reviewed cards whose stability is at least `days` (a "mature" card). */
export function maturity(cards: Schedulable[], days = 21): number {
  if (cards.length === 0) return 0;
  return cards.filter((c) => c.srs.phase === 2 && c.srs.stability >= days).length / cards.length;
}
