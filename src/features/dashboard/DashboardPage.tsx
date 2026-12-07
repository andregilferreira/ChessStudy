import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { repos, training } from '../../app/services';
import { chessGame } from '../../content/chess';
import { themeById } from '../../content/chess/themes';
import { addDays, dateKey, streak, weekStartOf } from '../../core/plan/dates';
import { findWeakThemes, MIN_ATTEMPTS } from '../../core/plan/planGenerator';
import { repertoireStats } from '../../core/openings/repertoire';
import { maturity } from '../../core/srs/queue';
import type { DailyLog, PlanRecord } from '../../data/models';
import { GLOBAL, initialPuzzleRating } from '../../services/training';
import { RatingChart } from '../../ui/RatingChart';

const minutesOf = (l: DailyLog | undefined) => Object.values(l?.minutesByType ?? {}).reduce((s, m) => s + (m ?? 0), 0);
const isActive = (l: DailyLog) => minutesOf(l) >= 1 || l.puzzlesSolved + l.puzzlesFailed > 0 || l.reviews > 0;

function Heatmap({ logs, goal }: { logs: Map<string, DailyLog>; goal: number }) {
  const today = dateKey(new Date());
  const start = addDays(weekStartOf(new Date()), -7 * 25);
  const days: string[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) days.push(d);
  return (
    <div className="heatmap" role="img" aria-label="Daily study minutes, last 26 weeks">
      {days.map((d) => {
        const m = minutesOf(logs.get(d));
        const lvl = m <= 0 ? 0 : m < goal * 0.34 ? 1 : m < goal * 0.67 ? 2 : m < goal ? 3 : 4;
        return <div key={d} className={lvl ? `l${lvl}` : ''} title={`${d}: ${Math.round(m)} min`} />;
      })}
    </div>
  );
}

export default function DashboardPage() {
  const profile = useLiveQuery(() => repos.profile.get(), []);
  const logs = useLiveQuery(() => repos.activity.all(), [], [] as DailyLog[]);
  const ratings = useLiveQuery(() => repos.ratings.all(), [], []);
  const reps = useLiveQuery(async () => {
    const list = await repos.repertoires.list();
    return Promise.all(
      list.map(async (r) => {
        const cards = await repos.srs.byGroup(r.id);
        return { rep: r, stats: repertoireStats(await repos.repertoires.nodes(r.id)), mature: maturity(cards), due: cards.filter((c) => c.srs.due <= Date.now()).length };
      }),
    );
  }, []);
  const [plan, setPlan] = useState<PlanRecord>();
  const [theme, setTheme] = useState('');
  const [table, setTable] = useState(false);
  useEffect(() => {
    training.ensurePlan().then(setPlan);
  }, []);

  const logMap = useMemo(() => new Map(logs.map((l) => [l.date, l])), [logs]);
  if (!profile) return null;

  const today = dateKey(new Date());
  const todayLog = logMap.get(today);
  const todayMin = minutesOf(todayLog);
  const goal = profile.minutesPerDay;
  const curStreak = streak(new Set(logs.filter(isActive).map((l) => l.date)), today);
  const global = ratings.find((r) => r.themeId === GLOBAL);
  const themeRatings = ratings.filter((r) => r.themeId !== GLOBAL && themeById.has(r.themeId)).sort((a, b) => b.attempts - a.attempts);
  const weak = new Set(
    findWeakThemes(
      themeRatings.map((r) => r.themeId),
      Object.fromEntries(themeRatings.map((r) => [r.themeId, { rating: r.rating, attempts: r.attempts }])),
    ),
  );
  const chartTheme = themeRatings.find((r) => r.themeId === theme);
  const totalDue = reps?.reduce((s, r) => s + r.due, 0) ?? 0;
  const todayTasks = plan?.days.find((d) => d.date === today)?.tasks ?? [];
  const tasksDone = todayTasks.filter((t) => todayLog?.tasksDone.includes(t.id)).length;
  const level = chessGame.levels.find((l) => l.id === profile.levelId);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const weekMin = week.reduce((s, d) => s + minutesOf(logMap.get(d)), 0);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">
            Level {level?.label} · goal {profile.targetRating}
          </p>
        </div>
        <Link className="btn primary" to="/plan">
          Today’s plan
        </Link>
      </div>

      <div className="grid cols-4">
        <div className="card stat">
          <span className="value">{curStreak}</span>
          <span className="label">day streak{curStreak && !todayLog ? ' — study today to keep it' : ''}</span>
        </div>
        <div className="card stat">
          <span className="value">
            {Math.round(todayMin)}
            <span className="muted" style={{ fontSize: '1rem' }}>
              /{goal} min
            </span>
          </span>
          <span className="label">today {todayMin >= goal ? '— goal met ✓' : ''}</span>
          <div className="progress" style={{ marginTop: 6 }}>
            <div style={{ width: `${Math.min(100, (todayMin / goal) * 100)}%` }} />
          </div>
        </div>
        <div className="card stat">
          <span className="value">{Math.round(global?.rating ?? initialPuzzleRating(profile))}</span>
          <span className="label">puzzle rating{global ? ` · ±${Math.round(global.rd * 2)}` : ' (provisional)'}</span>
        </div>
        <div className="card stat">
          <span className="value">{totalDue}</span>
          <span className="label">
            opening moves due {totalDue > 0 && <Link to="/openings">· drill</Link>}
          </span>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="card stack">
          <div className="row between">
            <h2 style={{ margin: 0 }}>Today</h2>
            <span className="muted small">
              {tasksDone}/{todayTasks.length} tasks
            </span>
          </div>
          {todayTasks.length ? (
            todayTasks.map((t) => (
              <div key={t.id} className="row between small">
                <Link to={t.route} style={{ textDecoration: todayLog?.tasksDone.includes(t.id) ? 'line-through' : undefined }}>
                  {t.title}
                </Link>
                <span className="muted">{t.minutes} min</span>
              </div>
            ))
          ) : (
            <p className="muted small">Rest day — or get ahead on tomorrow.</p>
          )}
        </div>
        <div className="card stack">
          <div className="row between">
            <h2 style={{ margin: 0 }}>Activity</h2>
            <span className="muted small">{Math.round(weekMin)} min in the last 7 days</span>
          </div>
          <Heatmap logs={logMap} goal={goal} />
          <div className="row small muted">
            Less
            <span className="heatmap" style={{ gridTemplateRows: '12px', display: 'inline-grid' }}>
              <div />
              <div className="l1" />
              <div className="l2" />
              <div className="l3" />
              <div className="l4" />
            </span>
            Goal met
          </div>
        </div>
      </div>

      <div className="card stack">
        <div className="row between">
          <h2 style={{ margin: 0 }}>Puzzle rating over time</h2>
          <div className="row">
            <select value={theme} onChange={(e) => setTheme(e.target.value)} style={{ width: 'auto' }} aria-label="Compare with theme">
              <option value="">Overall only</option>
              {themeRatings.map((r) => (
                <option key={r.themeId} value={r.themeId}>
                  vs {themeById.get(r.themeId)!.label}
                </option>
              ))}
            </select>
            <button className="small" onClick={() => setTable((x) => !x)}>
              {table ? 'Chart' : 'Table'}
            </button>
          </div>
        </div>
        {table ? (
          <table className="small">
            <thead>
              <tr>
                <th>Date</th>
                <th>Overall</th>
                {chartTheme && <th>{themeById.get(chartTheme.themeId)!.label}</th>}
              </tr>
            </thead>
            <tbody>
              {(global?.history ?? [])
                .slice()
                .reverse()
                .map((p) => (
                  <tr key={p.ts}>
                    <td>{dateKey(p.ts)}</td>
                    <td>{p.rating}</td>
                    {chartTheme && <td>{chartTheme.history.find((h) => dateKey(h.ts) === dateKey(p.ts))?.rating ?? '—'}</td>}
                  </tr>
                ))}
            </tbody>
          </table>
        ) : (
          <RatingChart
            series={[
              { name: 'Overall', color: 'var(--series-1)', points: global?.history ?? [] },
              ...(chartTheme ? [{ name: themeById.get(chartTheme.themeId)!.label, color: 'var(--series-2)', points: chartTheme.history }] : []),
            ]}
          />
        )}
      </div>

      <div className="grid cols-2">
        <div className="card stack">
          <h2>Themes</h2>
          {themeRatings.length ? (
            <table className="small">
              <thead>
                <tr>
                  <th>Theme</th>
                  <th>Rating</th>
                  <th>Solved</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {themeRatings.map((r) => (
                  <tr key={r.themeId}>
                    <td>
                      <Link to={`/tactics?themes=${r.themeId}`}>{themeById.get(r.themeId)!.label}</Link>
                    </td>
                    <td>{r.attempts >= MIN_ATTEMPTS ? Math.round(r.rating) : <span className="muted">—</span>}</td>
                    <td>
                      {r.solved}/{r.attempts}
                    </td>
                    <td>{weak.has(r.themeId) && <span className="tag" style={{ color: 'var(--warn)' }}>⚠ weak</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted small">
              No puzzles yet. <Link to="/tactics">Start with tactics</Link>.
            </p>
          )}
          <p className="muted small">Ratings show after {MIN_ATTEMPTS} puzzles in a theme. Weak themes get extra time in your plan.</p>
        </div>
        <div className="card stack">
          <h2>Repertoire coverage</h2>
          {reps?.length ? (
            <table className="small">
              <thead>
                <tr>
                  <th>Repertoire</th>
                  <th>Moves</th>
                  <th>Lines</th>
                  <th>Mature</th>
                  <th>Due</th>
                </tr>
              </thead>
              <tbody>
                {reps.map(({ rep, stats, mature, due }) => (
                  <tr key={rep.id}>
                    <td>
                      <Link to={`/openings/${rep.id}`}>
                        {rep.color === 'white' ? '♔' : '♚'} {rep.name}
                      </Link>
                    </td>
                    <td>{stats.userMoves}</td>
                    <td>{stats.lines}</td>
                    <td>{Math.round(mature * 100)}%</td>
                    <td className={due ? 'warn' : 'muted'}>{due}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted small">
              No repertoires yet. <Link to="/openings">Add one</Link>.
            </p>
          )}
          <p className="muted small">Mature = remembered with an interval of 21+ days.</p>
        </div>
      </div>
    </div>
  );
}
