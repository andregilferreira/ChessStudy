import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { repos, training } from '../../app/services';
import { chessGame } from '../../content/chess';
import { dateKey, parseDateKey } from '../../core/plan/dates';
import type { DayPlan, PlanTask } from '../../core/plan/types';
import type { DailyLog } from '../../data/models';

const TYPE_LABEL = new Map(chessGame.contentTypes.map((t) => [t.id, t.label]));

/** Tasks whose type already has enough logged minutes that day (in plan order). */
export function autoDone(day: DayPlan, log: DailyLog | undefined): Set<string> {
  const done = new Set<string>();
  if (!log) return done;
  const left = { ...log.minutesByType };
  for (const t of day.tasks) {
    const have = left[t.type] ?? 0;
    if (have >= t.minutes * 0.9) {
      done.add(t.id);
      left[t.type] = have - t.minutes;
    } else left[t.type] = 0;
  }
  return done;
}

function TaskRow({ task, done, onToggle, isToday }: { task: PlanTask; done: boolean; onToggle: () => void; isToday: boolean }) {
  return (
    <div className={'task' + (done ? ' done' : '')}>
      <input type="checkbox" checked={done} onChange={onToggle} aria-label={`Mark ${task.title} done`} />
      <div style={{ minWidth: 0 }}>
        <div className="title">
          {isToday ? <Link to={task.route}>{task.title}</Link> : task.title}
        </div>
        <div className="muted small">
          {task.minutes} min · {TYPE_LABEL.get(task.type)}
          {task.detail ? ` · ${task.detail}` : ''}
        </div>
      </div>
    </div>
  );
}

export default function PlanPage() {
  const [plan, setPlan] = useState<Awaited<ReturnType<typeof training.ensurePlan>>>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    training.ensurePlan().then(setPlan);
  }, []);
  const logs = useLiveQuery(
    async () => (plan ? await repos.activity.range(plan.days[0].date, plan.days[6].date) : []),
    [plan?.weekStart],
    [] as DailyLog[],
  );
  const today = dateKey(new Date());
  const logByDate = new Map(logs.map((l) => [l.date, l]));

  // Tick off today's tasks whose time has been logged.
  useEffect(() => {
    const day = plan?.days.find((d) => d.date === today);
    if (!day) return;
    const log = logByDate.get(today);
    for (const id of autoDone(day, log)) if (!log?.tasksDone.includes(id)) repos.activity.setTaskDone(today, id, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, logs]);

  if (!plan) return <div className="empty">Building your plan…</div>;

  const regenerate = async () => {
    setBusy(true);
    setPlan(await training.ensurePlan(true));
    setBusy(false);
  };
  const level = chessGame.levels.find((l) => l.id === plan.levelId);
  const total = plan.days.reduce((s, d) => s + d.tasks.length, 0);
  const done = plan.days.reduce((s, d) => s + d.tasks.filter((t) => logByDate.get(d.date)?.tasksDone.includes(t.id)).length, 0);
  const todayPlan = plan.days.find((d) => d.date === today);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>This week</h1>
          <p className="muted">
            Week of {parseDateKey(plan.weekStart).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })} · level {level?.label}
          </p>
        </div>
        <button onClick={regenerate} disabled={busy}>
          {busy ? 'Rebuilding…' : 'Rebuild plan'}
        </button>
      </div>

      <div className="grid cols-2">
        <div className="card stack">
          <h2>Week progress</h2>
          <div className="row between">
            <span>
              {done} of {total} tasks
            </span>
            <span className="muted">{total ? Math.round((done / total) * 100) : 0}%</span>
          </div>
          <div className="progress">
            <div style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </div>
          <div className="chips">
            {plan.allocations.map((a) => (
              <span key={a.type} className="tag">
                {TYPE_LABEL.get(a.type)} {a.minutes} min
              </span>
            ))}
          </div>
        </div>
        <div className="card stack">
          <h2>Why this plan</h2>
          {plan.basis.notes.length ? (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {plan.basis.notes.map((n) => (
                <li key={n} className="small">
                  {n}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Based on your level’s curriculum. It adapts as you solve puzzles and review openings.</p>
          )}
        </div>
      </div>

      {todayPlan && (
        <div className="card">
          <h2>Today</h2>
          {todayPlan.tasks.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              isToday
              done={!!logByDate.get(today)?.tasksDone.includes(t.id)}
              onToggle={() => repos.activity.setTaskDone(today, t.id, !logByDate.get(today)?.tasksDone.includes(t.id))}
            />
          ))}
        </div>
      )}

      <div className="week">
        {plan.days.map((d) => {
          const date = parseDateKey(d.date);
          const log = logByDate.get(d.date);
          return (
            <div key={d.date} className={'card day' + (d.date === today ? ' today' : d.date < today ? ' past' : '')}>
              <div className="row between">
                <strong>{date.toLocaleDateString(undefined, { weekday: 'short' })}</strong>
                <span className="muted small">{d.tasks.reduce((s, t) => s + t.minutes, 0)} min</span>
              </div>
              {d.tasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  isToday={d.date === today}
                  done={!!log?.tasksDone.includes(t.id)}
                  onToggle={() => repos.activity.setTaskDone(d.date, t.id, !log?.tasksDone.includes(t.id))}
                />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
