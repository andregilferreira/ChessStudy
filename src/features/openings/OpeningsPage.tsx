import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { repertoireService, repos } from '../../app/services';
import { chessGame } from '../../content/chess';
import { repertoireStats } from '../../core/openings/repertoire';
import { maturity } from '../../core/srs/queue';
import type { Color } from '../../core/game/types';

export default function OpeningsPage() {
  const navigate = useNavigate();
  const profile = useLiveQuery(() => repos.profile.get(), []);
  const data = useLiveQuery(async () => {
    const reps = await repos.repertoires.list();
    const now = Date.now();
    return Promise.all(
      reps.map(async (r) => {
        const [nodes, cards] = await Promise.all([repos.repertoires.nodes(r.id), repos.srs.byGroup(r.id)]);
        return { rep: r, stats: repertoireStats(nodes), due: cards.filter((c) => c.srs.due <= now).length, mature: maturity(cards), cards: cards.length };
      }),
    );
  }, []);
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState<Color>('white');
  const [pgn, setPgn] = useState('');
  const [msg, setMsg] = useState<{ kind: 'good' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const owned = new Set(data?.map((d) => d.rep.sourceOpeningId));
  const totalDue = data?.reduce((s, d) => s + d.due, 0) ?? 0;

  async function create() {
    setBusy(true);
    setMsg(null);
    try {
      const rep = await repertoireService.createEmpty(name.trim() || `My ${color} repertoire`, color);
      if (pgn.trim()) {
        const res = await repertoireService.importPgn(rep, pgn);
        if (res.errors.length && !res.added) {
          await repos.repertoires.remove(rep.id);
          setMsg({ kind: 'bad', text: res.errors.slice(0, 3).join('\n') });
          return;
        }
        if (res.errors.length) setMsg({ kind: 'bad', text: `Imported ${res.added} moves; skipped: ${res.errors.slice(0, 3).join('; ')}` });
      }
      navigate(`/openings/${rep.id}`);
    } finally {
      setBusy(false);
    }
  }

  async function readFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 5_000_000) {
      setMsg({ kind: 'bad', text: 'That file is over 5 MB. Split it or import a smaller PGN.' });
      return;
    }
    setPgn(await f.text());
    if (!name) setName(f.name.replace(/\.pgn$/i, ''));
  }

  async function addStarter(id: string) {
    const def = chessGame.openings.find((o) => o.id === id);
    if (!def) return;
    setBusy(true);
    await repertoireService.createFromOpening(def);
    setBusy(false);
  }

  if (!data || !profile) return null;
  const starters = chessGame.openings.filter((o) => !owned.has(o.id));

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Openings</h1>
          <p className="muted">Each of your moves is a flashcard, scheduled with spaced repetition (FSRS). Mistakes bring the line back sooner.</p>
        </div>
        <div className="row">
          <button onClick={() => setShowNew((s) => !s)}>{showNew ? 'Close' : 'New / import PGN'}</button>
        </div>
      </div>

      {showNew && (
        <div className="card stack">
          <h2>New repertoire</h2>
          <div className="grid cols-2">
            <label className="field">
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sicilian as Black" />
            </label>
            <div className="field">
              <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>I play</span>
              <div className="chips">
                {(['white', 'black'] as const).map((c) => (
                  <button key={c} className={'chip' + (color === c ? ' on' : '')} onClick={() => setColor(c)}>
                    {c === 'white' ? '♔ White' : '♚ Black'}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <label className="field">
            PGN <span className="muted small">optional — paste moves with variations, or leave empty and build on the board</span>
            <textarea rows={6} value={pgn} onChange={(e) => setPgn(e.target.value)} placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 (3. Bc4 Bc5) 3... a6 *" />
          </label>
          <div className="row">
            <input ref={file} type="file" accept=".pgn,text/plain" style={{ display: 'none' }} onChange={(e) => readFile(e.target.files?.[0])} />
            <button onClick={() => file.current?.click()}>Load .pgn file</button>
            <button className="primary" onClick={create} disabled={busy}>
              {busy ? 'Importing…' : 'Create'}
            </button>
          </div>
          {msg && <div className={'banner ' + msg.kind} style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>}
        </div>
      )}

      {data.length === 0 ? (
        <div className="card empty">
          <p>No repertoires yet. Add a starter below or import your own PGN.</p>
        </div>
      ) : (
        <div className="grid cols-2">
          {data.map(({ rep, stats, due, mature, cards }) => (
            <div key={rep.id} className="card stack">
              <div className="row between">
                <h2 style={{ margin: 0 }}>
                  {rep.color === 'white' ? '♔' : '♚'} <Link to={`/openings/${rep.id}`}>{rep.name}</Link>
                </h2>
                {due > 0 && <span className="tag" style={{ color: 'var(--warn)' }}>{due} due</span>}
              </div>
              <div className="grid cols-3 small">
                <div className="stat">
                  <span className="value">{stats.userMoves}</span>
                  <span className="label">your moves</span>
                </div>
                <div className="stat">
                  <span className="value">{stats.lines}</span>
                  <span className="label">lines</span>
                </div>
                <div className="stat">
                  <span className="value">{Math.round(mature * 100)}%</span>
                  <span className="label">mature (21d+)</span>
                </div>
              </div>
              <div className="row">
                <button className="primary" disabled={!due} onClick={() => navigate(`/openings/${rep.id}/drill`)}>
                  {due ? `Drill ${due}` : cards ? 'Nothing due' : 'No moves yet'}
                </button>
                <Link className="btn" to={`/openings/${rep.id}`}>
                  Edit lines
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
      {totalDue > 0 && <p className="muted small">{totalDue} moves due across your repertoires.</p>}

      {starters.length > 0 && (
        <div className="card stack">
          <h2>Starter repertoires</h2>
          <p className="muted small">Main lines with the most common replies. Add one, then extend or prune it.</p>
          <div className="grid cols-3">
            {starters.map((o) => (
              <div key={o.id} className="row between" style={{ flexWrap: 'nowrap' }}>
                <span>
                  {o.color === 'white' ? '♔' : '♚'} {o.name} <span className="muted small">{o.eco}</span>
                  {o.levelIds.includes(profile.levelId) && <span className="muted small"> ★</span>}
                </span>
                <button className="small" disabled={busy} onClick={() => addStarter(o.id)}>
                  Add
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
