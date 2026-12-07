import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { db } from '../../data';
import { ENGINE_DEPTH_KEY, repertoireService, repos, training } from '../../app/services';
import { clampDepth, DEPTH_DEFAULT, DEPTH_MAX, DEPTH_MIN } from '../../engine/engineClient';
import { setTheme, currentTheme } from '../../app/theme';
import { chessGame, levelForRating } from '../../content/chess';
import type { Color } from '../../core/game/types';

const MINUTES = [10, 15, 20, 30, 45, 60, 90];

function strengthLabel(depth: number) {
  if (depth <= 12) return 'Fast';
  if (depth <= 16) return 'Balanced';
  if (depth <= 19) return 'Strong';
  return 'Maximum';
}

export default function Onboarding() {
  const navigate = useNavigate();
  const isSettings = useLocation().pathname === '/settings';
  const profile = useLiveQuery(async () => (await repos.profile.get()) ?? null, []);
  const [current, setCurrent] = useState(1000);
  const [target, setTarget] = useState(1400);
  const [minutes, setMinutes] = useState(30);
  const [color, setColor] = useState<Color | 'both'>('both');
  const [openingIds, setOpeningIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [depth, setDepth] = useState(DEPTH_DEFAULT);

  useEffect(() => {
    if (profile === undefined || loaded) return;
    if (profile) {
      setCurrent(profile.currentRating);
      setTarget(profile.targetRating);
      setMinutes(profile.minutesPerDay);
      setColor(profile.preferredColor);
      setOpeningIds(profile.preferredOpenings);
    }
    setLoaded(true);
  }, [profile, loaded]);

  useEffect(() => {
    repos.settings.get<number>(ENGINE_DEPTH_KEY).then((d) => d !== undefined && setDepth(clampDepth(d)));
  }, []);

  if (profile === undefined) return null;
  const level = levelForRating(current);
  const openings = chessGame.openings.filter((o) => color === 'both' || o.color === color);
  const toggleOpening = (id: string) => setOpeningIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const prev = profile;
      const saved = await repos.profile.save({
        currentRating: current,
        targetRating: Math.max(target, current),
        minutesPerDay: minutes,
        preferredColor: color,
        preferredOpenings: openingIds,
        levelId: level.id,
        variant: chessGame.id,
        notifyAt: prev?.notifyAt,
      });
      await repos.settings.set(ENGINE_DEPTH_KEY, clampDepth(depth));
      // Add the chosen starter repertoires that the user doesn't have yet.
      const existing = new Set((await repos.repertoires.list()).map((r) => r.sourceOpeningId));
      for (const id of saved.preferredOpenings) {
        const def = chessGame.openings.find((o) => o.id === id);
        if (def && !existing.has(def.id)) await repertoireService.createFromOpening(def);
      }
      const changed = !prev || prev.levelId !== saved.levelId || prev.minutesPerDay !== saved.minutesPerDay;
      await training.ensurePlan(changed);
      navigate(isSettings ? '/' : '/plan');
    } finally {
      setBusy(false);
    }
  }

  async function resetAll() {
    await db.delete();
    localStorage.removeItem('cs-theme');
    location.href = import.meta.env.BASE_URL;
  }

  return (
    <form className="stack" style={{ maxWidth: 720, margin: '0 auto' }} onSubmit={submit}>
      <div className="page-head">
        <div>
          <h1>{isSettings || profile ? 'Your profile' : 'Welcome to Chess Study'}</h1>
          <p className="muted">
            {isSettings || profile
              ? 'Changing your level or daily time rebuilds this week’s plan.'
              : 'A few questions to build your weekly study plan. You can change these later.'}
          </p>
        </div>
      </div>

      <div className="card stack">
        <div className="grid cols-2">
          <label className="field">
            Current rating
            <input type="number" min={100} max={3200} step={25} value={current} onChange={(e) => setCurrent(Number(e.target.value))} required />
            <span className="muted small">Your online blitz/rapid rating, or a guess.</span>
          </label>
          <label className="field">
            Target rating
            <input type="number" min={100} max={3300} step={25} value={target} onChange={(e) => setTarget(Number(e.target.value))} required />
            <span className="muted small">Where you want to be in the next few months.</span>
          </label>
        </div>
        <div className="banner">
          <strong>Level: {level.label}</strong> <span className="muted">— {level.summary}</span>
        </div>
      </div>

      <div className="card stack">
        <h2>Time per day</h2>
        <div className="chips" role="radiogroup" aria-label="Minutes per day">
          {MINUTES.map((m) => (
            <button type="button" key={m} role="radio" aria-checked={m === minutes} className={'chip' + (m === minutes ? ' on' : '')} onClick={() => setMinutes(m)}>
              {m} min
            </button>
          ))}
        </div>
      </div>

      <div className="card stack">
        <h2>Openings</h2>
        <div className="chips" role="radiogroup" aria-label="Preferred colour">
          {(['both', 'white', 'black'] as const).map((c) => (
            <button type="button" key={c} role="radio" aria-checked={c === color} className={'chip' + (c === color ? ' on' : '')} onClick={() => setColor(c)}>
              {c === 'both' ? 'Both colours' : `Mostly ${c}`}
            </button>
          ))}
        </div>
        <p className="muted small">Pick starter repertoires to drill (optional — you can import your own PGN later).</p>
        <div className="chips">
          {openings.map((o) => (
            <button
              type="button"
              key={o.id}
              className={'chip' + (openingIds.includes(o.id) ? ' on' : '')}
              onClick={() => toggleOpening(o.id)}
              aria-pressed={openingIds.includes(o.id)}
              title={o.levelIds.includes(level.id) ? 'Suits your level' : undefined}
            >
              {o.color === 'white' ? '♔' : '♚'} {o.name}
              {o.levelIds.includes(level.id) && ' ★'}
            </button>
          ))}
        </div>
        <p className="muted small">★ suits your level.</p>
      </div>

      {profile && (
        <div className="card stack">
          <h2>Engine strength</h2>
          <label className="field">
            Search depth: {depth} ({strengthLabel(depth)})
            <input type="range" min={DEPTH_MIN} max={DEPTH_MAX} step={1} value={depth} onChange={(e) => setDepth(Number(e.target.value))} />
            <span className="muted small">
              How deep Stockfish looks when it defends endgames and gives hints. Higher is more accurate but slower; each 4 steps doubles its thinking time.
              Default {DEPTH_DEFAULT}.
            </span>
          </label>
        </div>
      )}

      <div className="row between">
        <button className="primary" type="submit" disabled={busy || !loaded}>
          {busy ? 'Saving…' : isSettings || profile ? 'Save' : 'Build my plan'}
        </button>
        {(isSettings || profile) && (
          <button type="button" className="ghost" onClick={() => setTheme(currentTheme() === 'dark' ? 'light' : 'dark')}>
            Toggle dark / light
          </button>
        )}
      </div>

      {profile && (
        <div className="card stack" style={{ marginTop: 24 }}>
          <h2>Data</h2>
          <p className="muted small">Everything is stored in this browser (IndexedDB). Resetting deletes your profile, plans, repertoires and history.</p>
          <div className="row">
            {!confirmReset ? (
              <button type="button" className="danger" onClick={() => setConfirmReset(true)}>
                Reset all data…
              </button>
            ) : (
              <>
                <button type="button" className="danger" onClick={resetAll}>
                  Yes, delete everything
                </button>
                <button type="button" onClick={() => setConfirmReset(false)}>
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
