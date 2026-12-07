import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { repos } from '../../app/services';
import { chessGame } from '../../content/chess';
import type { EndgameDef, EndgameGoal } from '../../content/schema';
import { ENDGAME_MASTERY } from '../../services/training';

export function goalLabel(g: EndgameGoal): string {
  switch (g.kind) {
    case 'mate':
      return g.maxMoves ? `Mate within ${g.maxMoves} moves` : 'Checkmate';
    case 'promote':
      return g.maxMoves ? `Promote within ${g.maxMoves} moves` : 'Promote the pawn';
    case 'stopPawn':
      return 'Stop the pawn';
    case 'draw':
      return `Hold the draw for ${g.holdMoves} moves`;
  }
}

export default function EndgamesPage() {
  const profile = useLiveQuery(() => repos.profile.get(), []);
  const progress = useLiveQuery(() => repos.endgames.all(), [], []);
  const cards = useLiveQuery(() => repos.srs.byKind('endgame'), [], []);
  if (profile === undefined) return null;

  const levelIds = new Set(
    chessGame.curricula
      .find((c) => c.levelId === profile?.levelId)
      ?.items.flatMap((i) => i.targets.endgameIds ?? []) ?? [],
  );
  const mine = chessGame.endgames.filter((e) => levelIds.has(e.id));
  const rest = chessGame.endgames.filter((e) => !levelIds.has(e.id));
  const t = Date.now();
  const byId = new Map(progress.map((p) => [p.endgameId, p]));
  const due = (id: string) => cards.filter((c) => c.groupId === id && c.srs.due <= t).length;

  const tile = (e: EndgameDef) => {
    const p = byId.get(e.id);
    const started = cards.some((c) => c.groupId === e.id);
    const d = due(e.id);
    return (
      <Link key={e.id} to={`/endgames/${e.id}`} className="card stack endgame-tile">
        <div className="row between">
          <strong>{e.title}</strong>
          {p?.mastered ? <span className="tag good">✓ Mastered</span> : started && d > 0 ? <span className="tag">{d} due</span> : null}
        </div>
        <span className="muted small">{goalLabel(e.goal)}</span>
        <div className="progress" aria-label={`${Math.min(p?.streak ?? 0, ENDGAME_MASTERY)} of ${ENDGAME_MASTERY} wins in a row`}>
          <div style={{ width: `${(Math.min(p?.streak ?? 0, ENDGAME_MASTERY) / ENDGAME_MASTERY) * 100}%` }} />
        </div>
        <span className="muted small">
          {p ? `${p.successes}/${p.attempts} converted${p.bestMoves ? ` · best ${p.bestMoves} moves` : ''}` : 'Not tried yet'}
        </span>
      </Link>
    );
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Endgames</h1>
          <p className="muted">
            Play key positions against Stockfish. Win {ENDGAME_MASTERY} times in a row to master one; mastered positions come back for review.
          </p>
        </div>
      </div>
      {mine.length > 0 && (
        <>
          <h2>Your level</h2>
          <div className="grid cols-3">{mine.map(tile)}</div>
        </>
      )}
      <h2>{mine.length ? 'More endgames' : 'All endgames'}</h2>
      <div className="grid cols-3">{rest.map(tile)}</div>
    </div>
  );
}
