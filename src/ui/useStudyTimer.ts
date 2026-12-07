import { useEffect } from 'react';
import type { ContentTypeId } from '../content/schema';

const IDLE_MS = 2 * 60_000;

/**
 * Counts time actively spent on a page (tab visible, input within the last
 * two minutes) and reports it in whole-minute chunks, plus the remainder on leave.
 */
export function useStudyTimer(type: ContentTypeId, log: (type: ContentTypeId, minutes: number) => void) {
  useEffect(() => {
    let activeMs = 0;
    let lastTick = Date.now();
    let lastInput = Date.now();
    const onInput = () => (lastInput = Date.now());
    const tick = () => {
      const t = Date.now();
      if (document.visibilityState === 'visible' && t - lastInput < IDLE_MS) activeMs += t - lastTick;
      lastTick = t;
      if (activeMs >= 60_000) {
        log(type, 1);
        activeMs -= 60_000;
      }
    };
    const id = window.setInterval(tick, 10_000);
    const events = ['pointerdown', 'keydown', 'scroll', 'wheel'] as const;
    events.forEach((e) => window.addEventListener(e, onInput, { passive: true }));
    return () => {
      tick();
      window.clearInterval(id);
      events.forEach((e) => window.removeEventListener(e, onInput));
      if (activeMs >= 10_000) log(type, Math.round(activeMs / 6000) / 10);
    };
  }, [type, log]);
}
