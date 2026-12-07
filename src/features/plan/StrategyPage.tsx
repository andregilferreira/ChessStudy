import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback } from 'react';
import { repos, training } from '../../app/services';
import { chessGame } from '../../content/chess';
import type { ContentTypeId } from '../../content/schema';
import { useStudyTimer } from '../../ui/useStudyTimer';

export default function StrategyPage() {
  const profile = useLiveQuery(() => repos.profile.get(), []);
  const studied = useLiveQuery(async () => new Set(await repos.concepts.studied()), [], new Set<string>());
  const log = useCallback((t: ContentTypeId, m: number) => void training.logMinutes(t, m), []);
  useStudyTimer('strategy', log);
  if (!profile) return null;

  const levelIdx = chessGame.levels.findIndex((l) => l.id === profile.levelId);
  const groups = chessGame.levels
    .map((l, i) => ({ level: l, i, items: chessGame.concepts.filter((c) => c.levelId === l.id) }))
    .filter((g) => g.items.length)
    .sort((a, b) => (a.i === levelIdx ? -1 : b.i === levelIdx ? 1 : a.i - b.i));

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Strategy</h1>
          <p className="muted">Short ideas to read, then look for in your own games. Time on this page counts toward your plan.</p>
        </div>
      </div>
      {groups.map(({ level, i, items }) => (
        <details key={level.id} open={i === levelIdx} className="card">
          <summary style={{ cursor: 'pointer' }}>
            <strong>{level.label}</strong>{' '}
            <span className="muted small">
              {items.filter((c) => studied.has(c.id)).length}/{items.length} studied{i === levelIdx ? ' · your level' : ''}
            </span>
          </summary>
          <div className="grid cols-2" style={{ marginTop: 12 }}>
            {items.map((c) => (
              <div key={c.id} className="card stack" style={{ background: 'var(--surface-2)' }}>
                <h3>{c.title}</h3>
                <p className="small">{c.summary}</p>
                <label className="row small" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    style={{ width: 'auto' }}
                    checked={studied.has(c.id)}
                    onChange={(e) => repos.concepts.setStudied(c.id, e.target.checked)}
                  />
                  Studied
                </label>
              </div>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
