import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { puzzleSource, repos, training } from '../../app/services';
import { chessGame } from '../../content/chess';
import { themeById } from '../../content/chess/themes';
import { chessRules as rules } from '../../core/game/chessRules';
import { hint, solverColor, startPuzzle, submitMove, type PuzzleState } from '../../core/puzzle/puzzleChecker';
import type { PuzzleRecord } from '../../data/models';
import { GLOBAL, initialPuzzleRating } from '../../services/training';
import { Board, type Arrow } from '../../ui/Board';

type Phase = 'loading' | 'intro' | 'playing' | 'solved' | 'failed' | 'empty' | 'error';
interface Outcome {
  solved: boolean;
  before: number;
  after: number;
}

const arrowOf = (uci: string, color: Arrow['color']): Arrow => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), color });

export default function TacticsPage() {
  const [params, setParams] = useSearchParams();
  const selected = useMemo(() => (params.get('themes') ?? '').split(',').filter(Boolean), [params]);
  const profile = useLiveQuery(() => repos.profile.get(), []);
  const ratings = useLiveQuery(() => repos.ratings.all(), [], []);

  const [puzzle, setPuzzle] = useState<PuzzleRecord | null>(null);
  const [state, setState] = useState<PuzzleState | null>(null);
  const [shownFen, setShownFen] = useState<string | null>(null);
  const [shownLast, setShownLast] = useState<string | undefined>();
  const [phase, setPhase] = useState<Phase>('loading');
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [usedHint, setUsedHint] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState('');
  const [solutionStep, setSolutionStep] = useState<number | null>(null);
  const started = useRef(0);
  const recorded = useRef(false);
  const timers = useRef<number[]>([]);

  const levelThemes = useMemo(() => {
    const cur = chessGame.curricula.find((c) => c.levelId === profile?.levelId);
    const ids = new Set(cur?.items.flatMap((i) => (i.type === 'tactics' ? (i.targets.themeIds ?? []) : [])) ?? []);
    return chessGame.themes.filter((t) => ids.has(t.id));
  }, [profile?.levelId]);
  const ratingOf = useCallback(
    (id: string) => ratings.find((r) => r.themeId === id),
    [ratings],
  );

  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const load = useCallback(async () => {
    if (!profile) return;
    timers.current.forEach(clearTimeout);
    setPhase('loading');
    setArrows([]);
    setOutcome(null);
    setUsedHint(false);
    setSolutionStep(null);
    recorded.current = false;
    try {
      const themes = selected.length ? selected : levelThemes.map((t) => t.id);
      const base = selected.length === 1 ? ratingOf(selected[0]) : undefined;
      const rating = (base ?? ratingOf(GLOBAL))?.rating ?? initialPuzzleRating(profile);
      const p = await puzzleSource.next({ themes, rating });
      if (!p) {
        setPhase('empty');
        return;
      }
      const s = startPuzzle(p, rules);
      setPuzzle(p);
      setState(s);
      // Show the position before the opponent's move, then play it.
      setShownFen(p.fen);
      setShownLast(undefined);
      setPhase('intro');
      later(() => {
        setShownFen(s.fen);
        setShownLast(s.lastMove);
        setPhase('playing');
        started.current = Date.now();
      }, 600);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
    }
    // ratings are read at load time only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, selected.join(','), levelThemes]);

  useEffect(() => {
    load();
  }, [load]);

  async function finish(p: PuzzleRecord, solved: boolean) {
    if (recorded.current) return;
    recorded.current = true;
    puzzleSource.markAttempted(p.id);
    const r = await training.recordPuzzle(p, solved, Date.now() - started.current);
    setOutcome({ solved, before: r.before, after: r.after });
  }

  function onMove(uci: string) {
    if (!state || !puzzle || phase !== 'playing') return;
    const res = submitMove(state, uci, rules);
    setArrows([]);
    if (res.kind === 'illegal') return;
    if (res.kind === 'wrong') {
      setState(res.state);
      setShownFen(res.state.fen);
      setShownLast(res.state.lastMove);
      setArrows([arrowOf(res.expected, 'green')]);
      setPhase('failed');
      finish(puzzle, false);
      return;
    }
    if (res.kind === 'solved') {
      setState(res.state);
      setShownFen(res.state.fen);
      setShownLast(res.state.lastMove);
      setPhase('solved');
      finish(puzzle, !usedHint);
      return;
    }
    // Correct: show the user's move, then the opponent's reply.
    const mid = rules.play(state.fen, uci)!;
    setShownFen(mid.fenAfter);
    setShownLast(mid.uci);
    setState(res.state);
    setPhase('intro');
    later(() => {
      setShownFen(res.state.fen);
      setShownLast(res.reply);
      setPhase('playing');
    }, 350);
  }

  function showHint() {
    if (!state) return;
    const h = hint(state);
    if (!h) return;
    setUsedHint(true);
    setArrows(usedHint ? [arrowOf(h, 'blue')] : [{ from: h.slice(0, 2), to: h.slice(0, 2), color: 'blue' }]);
  }

  function retry() {
    if (!puzzle) return;
    const s = startPuzzle(puzzle, rules);
    setState(s);
    setShownFen(s.fen);
    setShownLast(s.lastMove);
    setArrows([]);
    setSolutionStep(null);
    setPhase('playing');
  }

  // Solution viewer: positions after each move from the puzzle start.
  const solution = useMemo(() => {
    if (!puzzle) return [];
    const out: { fen: string; uci: string; san: string }[] = [];
    let fen = puzzle.fen;
    for (const m of puzzle.moves) {
      const r = rules.play(fen, m);
      if (!r) break;
      out.push({ fen: r.fenAfter, uci: r.uci, san: r.san });
      fen = r.fenAfter;
    }
    return out;
  }, [puzzle]);
  function step(i: number) {
    const k = Math.max(0, Math.min(solution.length - 1, i));
    setSolutionStep(k);
    setShownFen(solution[k].fen);
    setShownLast(solution[k].uci);
    setArrows([]);
  }

  const toggleTheme = (id: string) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setParams(next.length ? { themes: next.join(',') } : {}, { replace: true });
  };

  const global = ratingOf(GLOBAL);
  const orientation = state ? solverColor(state, rules) : 'white';
  const done = phase === 'solved' || phase === 'failed';

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Tactics</h1>
          <p className="muted">
            Puzzle rating <strong>{Math.round(global?.rating ?? initialPuzzleRating(profile))}</strong>
            {global && <span> · {global.attempts} solved or failed</span>}
          </p>
        </div>
      </div>

      <div className="card stack">
        <div className="row between">
          <strong>Themes</strong>
          {selected.length > 0 && (
            <button className="small ghost" onClick={() => setParams({}, { replace: true })}>
              Clear (all themes for your level)
            </button>
          )}
        </div>
        <div className="chips">
          {[...levelThemes, ...chessGame.themes.filter((t) => selected.includes(t.id) && !levelThemes.includes(t))].map((t) => {
            const r = ratingOf(t.id);
            return (
              <button key={t.id} className={'chip' + (selected.includes(t.id) ? ' on' : '')} onClick={() => toggleTheme(t.id)} title={t.description}>
                {t.label}
                {r && r.attempts >= 3 ? ` ${Math.round(r.rating)}` : ''}
              </button>
            );
          })}
        </div>
        <details>
          <summary className="muted small" style={{ cursor: 'pointer' }}>
            More themes
          </summary>
          <div className="chips" style={{ marginTop: 8 }}>
            {chessGame.themes
              .filter((t) => !levelThemes.includes(t))
              .map((t) => (
                <button key={t.id} className={'chip' + (selected.includes(t.id) ? ' on' : '')} onClick={() => toggleTheme(t.id)} title={t.description}>
                  {t.label}
                </button>
              ))}
          </div>
        </details>
      </div>

      <div className="train">
        <div>
          {shownFen ? (
            <Board
              fen={shownFen}
              rules={rules}
              orientation={orientation}
              movable={phase === 'playing' ? orientation : undefined}
              lastMove={shownLast}
              arrows={arrows}
              onMove={onMove}
            />
          ) : (
            <div className="board-wrap card empty">{phase === 'error' ? 'Could not load a puzzle.' : 'Loading puzzles…'}</div>
          )}
        </div>

        <div className="card stack">
          {phase === 'loading' && <p className="muted">Finding a puzzle…</p>}
          {phase === 'error' && <div className="banner bad">{error}</div>}
          {phase === 'empty' && <div className="banner">No puzzles found for these themes. Try other themes.</div>}
          {(phase === 'intro' || phase === 'playing') && state && (
            <>
              <h2>{orientation === 'white' ? 'White' : 'Black'} to move</h2>
              <p className="muted small">Find the best move{puzzle && puzzle.moves.length > 3 ? ' — this puzzle has several moves' : ''}.</p>
              <div className="row">
                <button onClick={showHint} disabled={phase !== 'playing'} title="A hint means the puzzle counts as failed">
                  {usedHint ? 'Show move' : 'Hint'}
                </button>
                <button
                  className="ghost"
                  onClick={() => {
                    if (puzzle) finish(puzzle, false);
                    setPhase('failed');
                    setArrows(hint(state) ? [arrowOf(hint(state)!, 'green')] : []);
                  }}
                >
                  Give up
                </button>
              </div>
            </>
          )}
          {done && (
            <>
              <div className={'banner ' + (phase === 'solved' ? 'good' : 'bad')}>
                <strong>{phase === 'solved' ? (usedHint ? 'Solved with a hint' : 'Solved!') : 'Not quite'}</strong>
                {phase === 'failed' && <div className="small">The green arrow shows the move that works.</div>}
              </div>
              {outcome && (
                <p>
                  Rating {Math.round(outcome.after)}{' '}
                  <span className={outcome.after >= outcome.before ? 'good' : 'bad'}>
                    ({outcome.after >= outcome.before ? '+' : ''}
                    {Math.round(outcome.after - outcome.before)})
                  </span>
                </p>
              )}
              <div className="row">
                <button className="primary" onClick={load}>
                  Next puzzle
                </button>
                {phase === 'failed' && <button onClick={retry}>Try again</button>}
                <button onClick={() => step(solutionStep === null ? 0 : solutionStep)}>Solution</button>
              </div>
              {solutionStep !== null && (
                <div className="stack">
                  <div className="movelist">
                    {solution.map((m, i) => (
                      <span key={i} className={i === solutionStep ? 'cur' : ''} style={{ cursor: 'pointer', opacity: i === 0 ? 0.6 : 1 }} onClick={() => step(i)}>
                        {m.san}
                      </span>
                    ))}
                  </div>
                  <div className="row">
                    <button className="small" onClick={() => step(solutionStep - 1)} aria-label="Previous move">
                      ◀
                    </button>
                    <button className="small" onClick={() => step(solutionStep + 1)} aria-label="Next move">
                      ▶
                    </button>
                  </div>
                </div>
              )}
              {puzzle && (
                <div className="stack small">
                  <div className="chips">
                    {puzzle.themes
                      .filter((t) => themeById.has(t))
                      .map((t) => (
                        <span key={t} className="tag">
                          {themeById.get(t)!.label}
                        </span>
                      ))}
                  </div>
                  <span className="muted">
                    Puzzle rated {puzzle.rating} ·{' '}
                    <a href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">
                      on Lichess
                    </a>
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
