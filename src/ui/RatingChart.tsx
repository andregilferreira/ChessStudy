import { useMemo, useRef, useState } from 'react';

export interface Series {
  name: string;
  color: string;
  points: { ts: number; rating: number }[];
}

const W = 600;
const H = 220;
const PAD = { l: 40, r: 12, t: 10, b: 24 };

/** Ratings over time: 2px lines, recessive grid, crosshair tooltip. One y-axis. */
export function RatingChart({ series }: { series: Series[] }) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.points);
  const scale = useMemo(() => {
    if (!all.length) return null;
    const t0 = Math.min(...all.map((p) => p.ts));
    const t1 = Math.max(...all.map((p) => p.ts), t0 + 86_400_000);
    const lo = Math.floor((Math.min(...all.map((p) => p.rating)) - 30) / 50) * 50;
    const hi = Math.ceil((Math.max(...all.map((p) => p.rating)) + 30) / 50) * 50;
    const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
    const y = (r: number) => PAD.t + (1 - (r - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
    const step = Math.max(50, Math.ceil((hi - lo) / 4 / 50) * 50);
    const ticks: number[] = [];
    for (let v = lo; v <= hi; v += step) ticks.push(v);
    return { t0, t1, x, y, ticks };
  }, [all]);
  if (!scale) return <p className="muted small">Solve a few puzzles to see your rating over time.</p>;

  const times = [...new Set(all.map((p) => p.ts))].sort((a, b) => a - b);
  const onMove = (e: React.PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    times.forEach((t, i) => {
      if (Math.abs(scale.x(t) - px) < Math.abs(scale.x(times[best]) - px)) best = i;
    });
    setHover(times[best]);
  };
  const fmt = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const near = (s: Series) => (hover === null ? undefined : s.points.filter((p) => p.ts <= hover).at(-1));

  return (
    <div className="chart">
      {series.length > 1 && (
        <div className="legend" style={{ marginBottom: 6 }}>
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Rating over time">
        {scale.ticks.map((v) => (
          <g key={v}>
            <line className="grid-line" x1={PAD.l} x2={W - PAD.r} y1={scale.y(v)} y2={scale.y(v)} />
            <text className="axis-label" x={PAD.l - 6} y={scale.y(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        <text className="axis-label" x={PAD.l} y={H - 6}>
          {fmt(scale.t0)}
        </text>
        <text className="axis-label" x={W - PAD.r} y={H - 6} textAnchor="end">
          {fmt(scale.t1)}
        </text>
        {series.map((s) =>
          s.points.length === 1 ? (
            <circle key={s.name} cx={scale.x(s.points[0].ts)} cy={scale.y(s.points[0].rating)} r={4} fill={s.color} />
          ) : (
            <polyline
              key={s.name}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={s.points.map((p) => `${scale.x(p.ts)},${scale.y(p.rating)}`).join(' ')}
            />
          ),
        )}
        {hover !== null && (
          <>
            <line className="grid-line" x1={scale.x(hover)} x2={scale.x(hover)} y1={PAD.t} y2={H - PAD.b} strokeDasharray="3 3" />
            {series.map((s) => {
              const p = near(s);
              return p ? <circle key={s.name} cx={scale.x(hover)} cy={scale.y(p.rating)} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} /> : null;
            })}
          </>
        )}
      </svg>
      {hover !== null && (
        <div className="tip" style={{ left: `${(scale.x(hover) / W) * 100}%`, top: 0 }}>
          <strong>{fmt(hover)}</strong>
          {series.map((s) => {
            const p = near(s);
            return p ? (
              <div key={s.name}>
                {s.name}: {p.rating}
              </div>
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}
