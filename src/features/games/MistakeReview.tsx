import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { repos, training } from '../../app/services';
import { chessRules as rules } from '../../core/game/chessRules';
import { hint, solverColor, startPuzzle, submitMove, type PuzzleState } from '../../core/puzzle/puzzleChecker';
import type { ImportedGame, PuzzleRecord, SrsCard } from '../../data/models';
import { Board, type Arrow } from '../../ui/Board';
import { MoveExplanation } from './MoveExplanation';

type Phase = 'loading' | 'intro' | 'playing' | 'solved' | 'failed' | 'empty';

interface Current {
  card: SrsCard;
  puzzle: PuzzleRecord;
  game?: ImportedGame;
}

const arrowOf = (uci: string, color: Arrow['color']): Arrow => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), color });

export default function MistakeReview() {
  const [cur, setCur] = useState<Current | null>(null);
  const [state, setState] = useState<PuzzleState | null>(null);
  const [shownFen, setShownFen] = useState<string | null>(null);
  const [shownLast, setShownLast] = useState<string | undefined>();
  const [phase, setPhase] = useState<Phase>('loading');
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [hints, setHints] = useState(0);
  const [nextDue, setNextDue] = useState<string>('');
  const started = useRef(0);
  const recorded = useRef(false);
  const timers = useRef<number[]>([]);
  const dueCount = useLiveQuery(() => repos.srs.dueCount('personalPuzzle', Date.now()), [phase], 0);

  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const load = useCallback(async (exclude?: string) => {
    timers.current.forEach(clearTimeout);
    setPhase('loading');
    setArrows([]);
    setHints(0);
    recorded.current = false;
    const next = await training.nextPersonalPuzzle(exclude);
    if (!next) {
      const cards = await repos.srs.byKind('personalPuzzle');
      const soonest = Math.min(...cards.map((c) => c.srs.due));
      setNextDue(Number.isFinite(soonest) ? new Date(soonest).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
      setPhase('empty');
      return;
    }
    const s = startPuzzle(next.puzzle, rules);
    setCur(next);
    setState(s);
    setShownFen(next.puzzle.fen);
    setShownLast(undefined);
    setPhase('intro');
    later(() => {
      setShownFen(s.fen);
      setShownLast(s.lastMove);
      setPhase('playing');
      started.current = Date.now();
    }, 600);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function finish(outcome: 'solved' | 'hint' | 'failed') {
    if (recorded.current || !cur) return;
    recorded.current = true;
    training.reviewPersonalPuzzle(cur.card, outcome, Date.now() - started.current);
  }

  function onMove(uci: string) {
    if (!state || phase !== 'playing') return;
    const res = submitMove(state, uci, rules);
    setArrows([]);
    if (res.kind === 'illegal') return;
    setState(res.state);
    setShownFen(res.state.fen);
    setShownLast(res.state.lastMove);
    if (res.kind === 'wrong') {
      setArrows([arrowOf(res.expected, 'green')]);
      setPhase('failed');
      finish('failed');
    } else if (res.kind === 'solved') {
      setPhase('solved');
      finish(hints > 0 ? 'hint' : 'solved');
    }
  }

  function showHint() {
    if (!state) return;
    const h = hint(state);
    if (!h) return;
    setHints((n) => n + 1);
    setArrows(hints > 0 ? [arrowOf(h, 'blue')] : [{ from: h.slice(0, 2), to: h.slice(0, 2), color: 'blue' }]);
  }

  function giveUp() {
    if (!state) return;
    const h = hint(state);
    setArrows(h ? [arrowOf(h, 'green')] : []);
    setPhase('failed');
    finish('failed');
  }

  if (phase === 'empty') {
    return (
      <div className="stack" style={{ maxWidth: 640 }}>
        <h1>Review my mistakes</h1>
        <div className="banner good">
          <strong>Nothing due right now.</strong>
          {nextDue && <div className="small">The next one comes back {nextDue}.</div>}
        </div>
        <div className="row">
          <Link className="btn primary" to="/games">
            Import another game
          </Link>
        </div>
      </div>
    );
  }

  const p = cur?.puzzle;
  const g = cur?.game;
  const orientation = state ? solverColor(state, rules) : 'white';
  const setupFen = state ? startPuzzle(state.puzzle, rules).fen : null;
  const playedSan = p?.origin && setupFen ? rules.play(setupFen, p.origin.played)?.san : undefined;
  const review = p?.origin && g?.reviews.find((r) => r.ply === p.origin!.ply);
  const opponent = g ? (g.userColor === 'white' ? g.black : g.white) : undefined;
  const fullMove = p?.origin ? Math.floor(p.origin.ply / 2) + 1 : 0;
  const done = phase === 'solved' || phase === 'failed';

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Review my mistakes</h1>
          <p className="muted">{dueCount} due · positions from your own games</p>
        </div>
        <Link className="btn" to="/games">
          My games
        </Link>
      </div>

      <div className="train">
        <div>
          {shownFen ? (
            <Board fen={shownFen} rules={rules} orientation={orientation} movable={phase === 'playing' ? orientation : undefined} lastMove={shownLast} arrows={arrows} onMove={onMove} />
          ) : (
            <div className="board-wrap card empty">Loading…</div>
          )}
        </div>

        <div className="card stack">
          {g && (
            <p className="small muted">
              {opponent ? `Your game vs ${opponent}` : 'Your game'}
              {g.date && `, ${g.date}`} · move {fullMove}
            </p>
          )}
          {(phase === 'intro' || phase === 'playing' || phase === 'loading') && (
            <>
              <h2>{orientation === 'white' ? 'White' : 'Black'} to move</h2>
              <p className="small">
                {playedSan ? (
                  <>
                    In the game you played <strong>{playedSan}</strong>, a {p?.origin?.kind}. Find a better move.
                  </>
                ) : (
                  'Find the best move.'
                )}
              </p>
              <div className="row">
                <button onClick={showHint} disabled={phase !== 'playing'} title="Solving with a hint brings the puzzle back sooner">
                  {hints > 0 ? 'Show move' : 'Hint'}
                </button>
                <button className="ghost" onClick={giveUp} disabled={phase !== 'playing'}>
                  Give up
                </button>
              </div>
            </>
          )}
          {done && (
            <>
              <div className={'banner ' + (phase === 'solved' ? 'good' : 'bad')}>
                <strong>{phase === 'solved' ? (hints > 0 ? 'Solved with a hint' : 'Solved!') : 'Not quite'}</strong>
                <div className="small">
                  {phase === 'solved'
                    ? hints > 0
                      ? 'It comes back soon so it sticks.'
                      : 'It comes back later, at a growing interval.'
                    : 'The green arrow shows the best move. This one comes back soon.'}
                </div>
              </div>
              {review && g && <MoveExplanation gameId={g.id} review={review} />}
              {review && (
                <p className="small muted">
                  Winning chances: {Math.round(review.before)}% before your move, {Math.round(review.after)}% after it.
                </p>
              )}
              <div className="row">
                <button className="primary" onClick={() => load(p?.id)}>
                  Next
                </button>
                {g && (
                  <Link className="btn" to={`/games/${g.id}`}>
                    Open the game
                  </Link>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
