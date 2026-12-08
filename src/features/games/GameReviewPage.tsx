import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { repos } from '../../app/services';
import type { MoveKind, MoveReview } from '../../core/analysis/gameReview';
import { chessRules as rules } from '../../core/game/chessRules';
import { Board, type Arrow } from '../../ui/Board';
import { countKinds } from './GamesPage';
import { MoveExplanation } from './MoveExplanation';

const GLYPH: Partial<Record<MoveKind, string>> = { inaccuracy: '?!', mistake: '?', blunder: '??' };
const KIND_CLASS: Partial<Record<MoveKind, string>> = { inaccuracy: 'warn', mistake: 'bad', blunder: 'bad' };
const KIND_LABEL: Record<MoveKind, string> = {
  best: 'Best move',
  good: 'Good move',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

export default function GameReviewPage() {
  const { id = '' } = useParams();
  const game = useLiveQuery(async () => (await repos.games.get(id)) ?? null, [id]);
  // Position index: 0 = start, k = after k moves.
  const [cursor, setCursor] = useState(0);
  const [showBest, setShowBest] = useState(false);

  const fens = useMemo(() => {
    if (!game) return [];
    const out = [game.startFen];
    for (const m of game.moves) out.push(rules.play(out[out.length - 1], m.uci)?.fenAfter ?? out[out.length - 1]);
    return out;
  }, [game]);
  const reviewAt = useMemo(() => new Map<number, MoveReview>(game?.reviews.map((r) => [r.ply, r]) ?? []), [game]);

  const go = (k: number) => {
    setCursor(Math.max(0, Math.min(fens.length - 1, k)));
    setShowBest(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') go(cursor - 1);
      else if (e.key === 'ArrowRight') go(cursor + 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (game === undefined) return null;
  if (game === null) return <div className="empty">Game not found. <Link to="/games">Back to my games</Link></div>;

  const kinds = countKinds(game);
  const lastPly = cursor - 1;
  const review = reviewAt.get(lastPly);
  // "Show best" goes back to the position before the move and draws both moves.
  const boardFen = showBest && review ? fens[lastPly] : fens[cursor];
  // Board: the move played (red), the best move (green) and, after the move played, the opponent's punishing reply (yellow).
  const reply = review?.explanation?.refutationUci;
  const arrows: Arrow[] =
    showBest && review?.best
      ? [
          { from: review.uci.slice(0, 2), to: review.uci.slice(2, 4), color: 'red' },
          { from: review.best.slice(0, 2), to: review.best.slice(2, 4), color: 'green' },
        ]
      : review?.best && reply
        ? [{ from: reply.slice(0, 2), to: reply.slice(2, 4), color: 'yellow' }]
        : [];
  const opponent = game.userColor === 'white' ? game.black : game.white;
  const bad = game.reviews.filter((r) => r.kind === 'mistake' || r.kind === 'blunder' || r.kind === 'inaccuracy');
  const moveNo = (ply: number) => {
    const blackFirst = rules.turn(game.startFen) === 'black';
    const n = Math.floor((ply + (blackFirst ? 1 : 0)) / 2) + 1;
    return (ply + (blackFirst ? 1 : 0)) % 2 === 0 ? `${n}.` : `${n}…`;
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>
            {game.white} vs {game.black}
          </h1>
          <p className="muted">
            {game.result}
            {game.opening && ` · ${game.opening}`}
            {game.date && ` · ${game.date}`} · you played {game.userColor}
          </p>
        </div>
        <Link className="btn" to="/games">
          All games
        </Link>
      </div>

      <div className="train">
        <div className="stack">
          <Board fen={boardFen} rules={rules} orientation={game.userColor} lastMove={showBest ? undefined : game.moves[lastPly]?.uci} arrows={arrows} />
          <div className="row">
            <button onClick={() => go(0)} aria-label="Start">
              ⏮
            </button>
            <button onClick={() => go(cursor - 1)} aria-label="Previous move">
              ◀
            </button>
            <button onClick={() => go(cursor + 1)} aria-label="Next move">
              ▶
            </button>
            <button onClick={() => go(fens.length - 1)} aria-label="End">
              ⏭
            </button>
            <span className="muted small">or use the ← → keys</span>
          </div>
        </div>

        <div className="stack">
          <div className="card stack">
            <h2>Your moves</h2>
            <p className="small">
              <span className="bad">
                {kinds.blunder} blunder{kinds.blunder === 1 ? '' : 's'}
              </span>{' '}
              · <span className="bad">{kinds.mistake} mistake{kinds.mistake === 1 ? '' : 's'}</span> ·{' '}
              <span className="warn">
                {kinds.inaccuracy} inaccurac{kinds.inaccuracy === 1 ? 'y' : 'ies'}
              </span>
            </p>
            <WinGraph values={game.whiteWin} user={game.userColor} cursor={cursor} marks={bad} onPick={go} />
            {game.puzzleIds.length > 0 ? (
              <p className="small">
                {game.puzzleIds.length} of your mistakes became puzzles. <Link to="/games/review">Review them</Link>
              </p>
            ) : (
              <p className="small muted">No mistakes or blunders to turn into puzzles. Well played!</p>
            )}
          </div>

          <div className="card stack">
            {cursor === 0 ? (
              <p className="muted small">Start position. Step through the game, or click a move.</p>
            ) : review ? (
              <>
                <div className={'banner' + (review.kind === 'mistake' || review.kind === 'blunder' ? ' bad' : review.kind === 'best' || review.kind === 'good' ? ' good' : '')}>
                  <strong>
                    {moveNo(lastPly)} {review.san}
                    {GLYPH[review.kind] ?? ''} — {KIND_LABEL[review.kind]}
                  </strong>
                  <div className="small">
                    Your winning chances: {Math.round(review.before)}% → {Math.round(review.after)}%
                  </div>
                </div>
                {review.bestSan && review.kind !== 'best' && (
                  <div className="row">
                    <span className="small">
                      Best was <strong>{review.bestSan}</strong>.
                    </span>
                    <button className="small" onClick={() => setShowBest((s) => !s)}>
                      {showBest ? 'Back to the game' : 'Show on the board'}
                    </button>
                  </div>
                )}
                {review.kind !== 'best' && review.kind !== 'good' && <MoveExplanation gameId={game.id} review={review} />}
              </>
            ) : (
              <p className="small">
                {moveNo(lastPly)} {game.moves[lastPly].san} <span className="muted">— {opponent}’s move</span>
              </p>
            )}
            <div className="movelist">
              {game.moves.map((m, ply) => {
                const r = reviewAt.get(ply);
                const glyph = r ? GLYPH[r.kind] : undefined;
                return (
                  <span key={ply} style={{ cursor: 'pointer' }} className={ply === lastPly ? 'cur' : r && KIND_CLASS[r.kind]} onClick={() => go(ply + 1)}>
                    {ply % 2 === (rules.turn(game.startFen) === 'white' ? 0 : 1) || ply === 0 ? <span className="muted">{moveNo(ply)} </span> : null}
                    {m.san}
                    {glyph}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The user's winning chances over the game; dots mark their bad moves. */
function WinGraph({
  values,
  user,
  cursor,
  marks,
  onPick,
}: {
  values: number[];
  user: 'white' | 'black';
  cursor: number;
  marks: MoveReview[];
  onPick: (k: number) => void;
}) {
  const W = 300;
  const H = 70;
  const n = Math.max(1, values.length - 1);
  const x = (i: number) => (i / n) * W;
  const y = (v: number) => H - (v / 100) * H;
  const mine = values.map((v) => (user === 'white' ? v : 100 - v));
  const pts = mine.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: '100%', height: 90, cursor: 'pointer', background: 'var(--surface-2)', borderRadius: 6 }}
      role="img"
      aria-label="Your winning chances during the game"
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onPick(Math.round(((e.clientX - box.left) / box.width) * n));
      }}
    >
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="var(--border)" strokeDasharray="3 3" />
      <polygon points={`0,${H} ${pts} ${W},${H}`} fill="var(--accent)" opacity={0.18} />
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth={1.5} />
      <line x1={x(cursor)} x2={x(cursor)} y1={0} y2={H} stroke="var(--text)" strokeWidth={1} opacity={0.5} />
      {marks.map((r) => (
        <circle key={r.ply} cx={x(r.ply + 1)} cy={y(mine[r.ply + 1])} r={3.5} fill={r.kind === 'inaccuracy' ? 'var(--warn)' : 'var(--bad)'} />
      ))}
    </svg>
  );
}
