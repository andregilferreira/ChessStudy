import { useEffect, useState } from 'react';
import { gameImport } from '../../app/services';
import type { Explanation } from '../../core/analysis/explain';
import type { MoveReview } from '../../core/analysis/gameReview';

const KIND_WORD: Record<string, string> = { inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder' };

/**
 * Why a move was bad and why the engine's move is better. Games imported before
 * explanations existed get one on demand (a couple of seconds of engine time), saved for next time.
 */
export function MoveExplanation({ gameId, review }: { gameId: string; review: MoveReview }) {
  const [loaded, setLoaded] = useState<{ key: string; e: Explanation | null } | null>(null);
  const key = `${gameId}:${review.ply}`;
  const stored = review.explanation;

  useEffect(() => {
    if (stored) return;
    let live = true;
    gameImport
      .explain(gameId, review.ply)
      .catch(() => null)
      .then((e) => live && setLoaded({ key, e }));
    return () => {
      live = false;
    };
  }, [gameId, review.ply, stored, key]);

  const e = stored ?? (loaded?.key === key ? loaded.e : undefined);
  if (e === undefined) return <p className="small muted">Working out why…</p>;
  if (e === null || (!e.whyBad.length && !e.whyBest.length)) return null;

  return (
    <div className="stack explain">
      {e.whyBad.length > 0 && (
        <div>
          <h3 className="explain-title bad">
            Why {review.san} was {KIND_WORD[review.kind] ?? 'not best'}
          </h3>
          <ul className="small explain-list">
            {e.whyBad.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {e.refutationLine && <p className="small muted">Likely continuation: {e.refutationLine}</p>}
        </div>
      )}
      {e.whyBest.length > 0 && review.bestSan && (
        <div>
          <h3 className="explain-title good">Why {review.bestSan} is better</h3>
          <ul className="small explain-list">
            {e.whyBest.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {e.bestLine && <p className="small muted">Engine line: {e.bestLine}</p>}
        </div>
      )}
    </div>
  );
}
