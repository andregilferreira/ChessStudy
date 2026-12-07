import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ENGINE_DEPTH_KEY, engine, repos, training } from '../../app/services';
import { chessGame } from '../../content/chess';
import { describeEnd, playEngine, playUser, startSession, withHint, type EndgameSession } from '../../core/endgame/endgameSession';
import { chessRules as rules } from '../../core/game/chessRules';
import { DEPTH_DEFAULT, EngineCancelled, timeForDepth } from '../../engine/engineClient';
import { formatScore, toPawns } from '../../engine/uci';
import { Board, type Arrow } from '../../ui/Board';
import { goalLabel } from './EndgamesPage';

/** Engine thinking time per reply at the default depth; scaled by the depth setting. */
const REPLY_MS = 700;
const HINT_MS = 1500;

interface Result {
  text: string;
  won: boolean;
  mastered: boolean;
  streak: number;
}

export default function EndgameDrill() {
  const { id = '' } = useParams();
  const def = chessGame.endgames.find((e) => e.id === id);
  const [index, setIndex] = useState<number | null>(null);
  const [s, setS] = useState<EndgameSession | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [busy, setBusy] = useState<'' | 'reply' | 'hint'>('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const startedAt = useRef(Date.now());
  const depth = useRef(DEPTH_DEFAULT);

  useEffect(() => {
    repos.settings.get<number>(ENGINE_DEPTH_KEY).then((d) => {
      if (d !== undefined) depth.current = d;
    });
  }, []);

  const start = useCallback(
    (i: number) => {
      if (!def) return;
      engine.stop();
      engine.newGame();
      setIndex(i);
      setS(startSession(def.fens[i], def.goal, rules, def.evalCheck ?? true));
      setArrows([]);
      setResult(null);
      setError('');
      setBusy('');
      startedAt.current = Date.now();
    },
    [def],
  );

  useEffect(() => {
    if (!def) return;
    let live = true;
    training.nextEndgamePosition(def).then((i) => live && start(i));
    return () => {
      live = false;
      engine.stop();
    };
  }, [def, start]);

  // Engine reply.
  useEffect(() => {
    if (!s || s.status !== 'engineTurn') return;
    let live = true;
    setBusy('reply');
    const minDelay = new Promise((r) => setTimeout(r, 250));
    engine
      .analyse(s.fen, { movetimeMs: timeForDepth(depth.current, REPLY_MS) })
      .then(async (a) => {
        await minDelay;
        if (!live) return;
        setBusy('');
        if (!a.bestMove) throw new Error('The engine found no move.');
        setS(playEngine(s, a.bestMove, rules, a.score ? toPawns(a.score) : undefined));
      })
      .catch((e) => {
        if (!live || e instanceof EngineCancelled) return;
        setBusy('');
        setError(e instanceof Error ? e.message : 'The engine failed.');
      });
    return () => {
      live = false;
    };
  }, [s]);

  // Record the result once, when the session ends.
  useEffect(() => {
    if (!def || !s || index === null || (s.status !== 'won' && s.status !== 'lost') || result) return;
    const text = describeEnd(s);
    setResult({ text, won: s.status === 'won', mastered: false, streak: 0 });
    training.recordEndgame(def, index, s, Date.now() - startedAt.current).then(({ progress }) =>
      setResult({ text, won: s.status === 'won', mastered: progress.mastered, streak: progress.streak }),
    );
  }, [def, s, index, result]);

  function onMove(uci: string) {
    if (!s || s.status !== 'userTurn') return;
    const next = playUser(s, uci, rules);
    if (!next) return;
    setArrows([]);
    setS(next);
  }

  async function hint() {
    if (!s || s.status !== 'userTurn' || busy) return;
    setBusy('hint');
    try {
      const a = await engine.analyse(s.fen, { movetimeMs: timeForDepth(depth.current, HINT_MS) });
      if (a.bestMove) {
        setArrows([{ from: a.bestMove.slice(0, 2), to: a.bestMove.slice(2, 4), color: 'green' }]);
        setS((cur) => (cur && cur.fen === s.fen ? withHint(cur) : cur));
      }
    } catch (e) {
      if (!(e instanceof EngineCancelled)) setError(e instanceof Error ? e.message : 'The engine failed.');
    } finally {
      setBusy((b) => (b === 'hint' ? '' : b));
    }
  }

  async function nextPosition() {
    if (!def || index === null) return;
    start(await training.nextEndgamePosition(def, index));
  }

  if (!def) return <div className="empty">Endgame not found.</div>;

  const limit = def.goal.kind === 'draw' ? def.goal.holdMoves : def.goal.maxMoves;
  const sanList = s?.plies.map((p) => p.san) ?? [];
  // Move numbers start from the side that moves first in the position.
  const blackFirst = s?.startFen.split(' ')[1] === 'b';
  const status = !s
    ? 'Loading…'
    : s.status === 'userTurn'
      ? 'Your move'
      : s.status === 'engineTurn'
        ? 'Stockfish is thinking…'
        : s.status === 'won'
          ? 'Success'
          : 'Not this time';

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <Link to="/endgames" className="small">
            ← Endgames
          </Link>
          <h1>{def.title}</h1>
          <p className="muted">
            {goalLabel(def.goal)} · you play {s?.user ?? '…'}
            {index !== null && def.fens.length > 1 ? ` · position ${index + 1} of ${def.fens.length}` : ''}
          </p>
        </div>
      </div>
      <div className="train">
        <div>
          {s ? (
            <Board
              fen={s.fen}
              rules={rules}
              orientation={s.user}
              movable={s.status === 'userTurn' ? s.user : undefined}
              lastMove={s.plies.at(-1)?.uci}
              arrows={arrows}
              onMove={onMove}
            />
          ) : (
            <div className="board-wrap card empty">Loading…</div>
          )}
        </div>
        <div className="card stack">
          <div className="row between">
            <h2>{status}</h2>
            {s && limit ? (
              <span className="tag" title={def.goal.kind === 'draw' ? 'Moves to hold' : 'Move limit'}>
                {s.userMoves} / {limit}
              </span>
            ) : null}
          </div>
          <p>{def.description}</p>
          {def.tip && <p className="muted small">Tip: {def.tip}</p>}
          <div className="movelist" aria-label="Moves">
            {sanList.length ? (
              sanList.map((m, i) => {
                const k = i + (blackFirst ? 1 : 0);
                const num = k % 2 === 0 ? `${k / 2 + 1}. ` : i === 0 ? `${(k + 1) / 2}… ` : '';
                return (
                  <span key={i}>
                    {num}
                    {m}
                  </span>
                );
              })
            ) : (
              <span className="muted">No moves yet</span>
            )}
          </div>
          {error && <div className="banner bad">{error}</div>}
          {result && (
            <div className={'banner ' + (result.won ? 'good' : 'bad')}>
              <strong>{result.text}</strong>
              {result.won && s && s.hints > 0 ? ` Done with ${s.hints} hint${s.hints > 1 ? 's' : ''}.` : ''}
              {result.mastered ? ' Mastered — it will come back for review.' : result.won && result.streak ? ` ${result.streak} in a row.` : ''}
              {!result.won && s?.userEval !== undefined && s.reason === 'evalLost' ? ` (Stockfish: ${formatScore({ cp: Math.round(s.userEval * 100) })})` : ''}
            </div>
          )}
          <div className="row">
            {s?.status === 'userTurn' && (
              <button onClick={hint} disabled={!!busy}>
                {busy === 'hint' ? 'Thinking…' : 'Hint'}
              </button>
            )}
            {s && index !== null && (
              <button className={result && !result.won ? 'primary' : ''} onClick={() => start(index)}>
                {result ? 'Try again' : 'Restart'}
              </button>
            )}
            {result && def.fens.length > 1 && (
              <button className={result.won ? 'primary' : ''} onClick={nextPosition}>
                Next position
              </button>
            )}
          </div>
          {s?.status === 'userTurn' && <p className="muted small">A hint counts against this attempt’s grade.</p>}
        </div>
      </div>
    </div>
  );
}
