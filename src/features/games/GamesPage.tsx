import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ENGINE_DEPTH_KEY, engine, gameImport, repos } from '../../app/services';
import type { Color } from '../../core/game/types';
import { chessRules as rules } from '../../core/game/chessRules';
import { DEPTH_DEFAULT, EngineCancelled, timeForDepth } from '../../engine/engineClient';
import type { ImportedGame } from '../../data/models';
import { parseGameText } from '../../services/gameImport';

/** Engine time per position at the default depth setting. */
const ANALYSIS_MS = 600;

export function countKinds(g: ImportedGame) {
  const c = { inaccuracy: 0, mistake: 0, blunder: 0 };
  for (const r of g.reviews) if (r.kind in c) c[r.kind as keyof typeof c]++;
  return c;
}

export default function GamesPage() {
  const navigate = useNavigate();
  const games = useLiveQuery(() => repos.games.list(), [], []);
  const due = useLiveQuery(() => repos.srs.dueCount('personalPuzzle', Date.now()), [], 0);
  const total = useLiveQuery(async () => (await repos.srs.byKind('personalPuzzle')).length, [], 0);

  const [text, setText] = useState('');
  const [color, setColor] = useState<Color>('white');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const parsed = useMemo(() => {
    if (!text.trim()) return { game: null, error: '' };
    try {
      return { game: parseGameText(text, rules), error: '' };
    } catch (e) {
      return { game: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [text]);

  // Suggest the user's colour from the player names whenever a new game is pasted.
  const guessed = parsed.game?.guessedColor;
  useEffect(() => {
    if (guessed) setColor(guessed);
  }, [guessed, text]);

  const existing = useLiveQuery(async () => (parsed.game ? ((await gameImport.existing(parsed.game, color)) ?? null) : null), [parsed.game, color], null);

  useEffect(() => () => engine.stop(), []);

  async function analyse() {
    if (!parsed.game) return;
    setError('');
    setProgress({ done: 0, total: parsed.game.moves.length + 1 });
    try {
      const depth = (await repos.settings.get<number>(ENGINE_DEPTH_KEY)) ?? DEPTH_DEFAULT;
      engine.newGame();
      const saved = await gameImport.importGame(text, parsed.game, color, {
        movetimeMs: timeForDepth(depth, ANALYSIS_MS),
        onProgress: (done, total) => setProgress({ done, total }),
      });
      navigate(`/games/${saved.id}`);
    } catch (e) {
      if (!(e instanceof EngineCancelled)) setError(e instanceof Error ? e.message : 'The analysis failed.');
      setProgress(null);
    }
  }

  const g = parsed.game;
  const busy = progress !== null;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>My games</h1>
          <p className="muted">Paste a game you played. Stockfish finds your mistakes, and each one becomes a puzzle you review until you get it right.</p>
        </div>
      </div>

      {total > 0 && (
        <div className="card row between">
          <div className="stat">
            <span className="value">{due}</span>
            <span className="label">
              of your {total} mistake{total === 1 ? '' : 's'} due for review
            </span>
          </div>
          {due > 0 ? (
            <Link className="btn primary" to="/games/review">
              Review my mistakes
            </Link>
          ) : (
            <span className="muted small">All caught up. They come back as they are due.</span>
          )}
        </div>
      )}

      <div className="card stack">
        <h2>Import a game</h2>
        <label className="field">
          PGN or moves
          <textarea
            rows={7}
            value={text}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
            placeholder={'[White "Me"]\n[Black "Friend"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 …'}
          />
          <span className="muted small">From Lichess: open the game, then Share &amp; export → copy the PGN. Only the main line is used.</span>
        </label>
        {parsed.error && <div className="banner bad">{parsed.error}</div>}
        {g && (
          <>
            <p className="small">
              <strong>{g.headers.White ?? 'White'}</strong> vs <strong>{g.headers.Black ?? 'Black'}</strong>
              {g.headers.Result && ` · ${g.headers.Result}`} · {Math.ceil(g.moves.length / 2)} moves
              {parsed.game && parsed.game.extraGames > 0 && <span className="muted"> · only the first game is imported</span>}
            </p>
            <div className="chips" role="radiogroup" aria-label="Your colour">
              <span className="muted small">You played</span>
              {(['white', 'black'] as const).map((c) => (
                <button type="button" key={c} role="radio" aria-checked={c === color} className={'chip' + (c === color ? ' on' : '')} disabled={busy} onClick={() => setColor(c)}>
                  {c === 'white' ? 'White' : 'Black'}
                </button>
              ))}
            </div>
            {existing && !busy && (
              <div className="banner">
                You already imported this game. <Link to={`/games/${existing.id}`}>Open its review</Link>, or analyse it again (its puzzles start over).
              </div>
            )}
          </>
        )}
        {busy && progress && (
          <div className="stack">
            <span className="small">
              Analysing position {Math.min(progress.done + 1, progress.total)} of {progress.total}…
            </span>
            <div className="progress">
              <div style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            </div>
          </div>
        )}
        {error && <div className="banner bad">{error}</div>}
        <div className="row">
          <button className="primary" onClick={analyse} disabled={!g || busy}>
            {existing ? 'Analyse again' : 'Analyse'}
          </button>
          {busy && (
            <button className="ghost" onClick={() => engine.stop()}>
              Cancel
            </button>
          )}
        </div>
      </div>

      {games.length > 0 && (
        <div className="card stack">
          <h2>Imported games</h2>
          <table>
            <tbody>
              {games.map((game) => {
                const c = countKinds(game);
                return (
                  <tr key={game.id}>
                    <td>
                      <Link to={`/games/${game.id}`}>
                        {game.white} vs {game.black}
                      </Link>
                      <div className="muted small">
                        {game.result} · {Math.ceil(game.moves.length / 2)} moves · you played {game.userColor}
                        {game.date && ` · ${game.date}`}
                      </div>
                    </td>
                    <td className="small">
                      <span className="bad">{c.blunder} blunder{c.blunder === 1 ? '' : 's'}</span> · {c.mistake} mistake{c.mistake === 1 ? '' : 's'} ·{' '}
                      <span className="muted">
                        {c.inaccuracy} inaccurac{c.inaccuracy === 1 ? 'y' : 'ies'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {confirmDelete === game.id ? (
                        <>
                          <button className="small danger" onClick={() => repos.games.remove(game.id).then(() => setConfirmDelete(null))}>
                            Delete
                          </button>{' '}
                          <button className="small" onClick={() => setConfirmDelete(null)}>
                            Keep
                          </button>
                        </>
                      ) : (
                        <button className="small ghost" onClick={() => setConfirmDelete(game.id)} aria-label={`Delete ${game.white} vs ${game.black}`}>
                          Delete…
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
