import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { compact } from '../stats';
import { shortLabel } from '../dates';

/**
 * Two small SVG charts in the app's dark look. One series each, so no legend: the card title
 * names what is plotted. Marks are pink (Socia), text uses text tokens, gridlines are hairlines.
 * Tap or arrow keys move a readout; every value is also in the table under the chart.
 */

const W = 340;
const H = 168;
const PAD = { l: 40, r: 36, t: 14, b: 24 }; // the right margin holds the "usual" label
const IW = W - PAD.l - PAD.r;
const IH = H - PAD.t - PAD.b;
const SERIES = 'var(--color-socia)';
const GRID = 'var(--color-line)';
const TEXT = 'var(--color-muted)';
const SURFACE = 'var(--color-card)';

/** Three clean ticks from 0 (bars) or a rounded floor (lines). */
function ticks(lo: number, hi: number, fromZero: boolean): number[] {
  const min = fromZero ? 0 : lo;
  const raw = (hi - min) / 3 || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = fromZero ? 0 : Math.floor(min / step) * step;
  return Array.from({ length: 5 }, (_, i) => start + i * step).filter((t, i, a) => i === 0 || a[i - 1] < hi);
}

function useReadout(count: number) {
  const [i, setI] = useState<number | null>(null);
  const fromPointer = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W - PAD.l;
    setI(Math.max(0, Math.min(count - 1, Math.round((x / IW) * (count - 1 || 1)))));
  };
  const fromKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'ArrowRight') setI((v) => Math.min(count - 1, (v ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setI((v) => Math.max(0, (v ?? count) - 1));
    else if (e.key === 'Escape') setI(null);
    else return;
    e.preventDefault();
  };
  return { i, setI, fromPointer, fromKey };
}

function Readout({ value, label, sub }: { value: string; label: string; sub?: string }) {
  return (
    <div className="min-h-10 text-[13px] leading-tight" aria-live="polite">
      <strong className="font-semibold text-ink">{value}</strong> <span className="text-muted">{label}</span>
      {sub && <div className="text-xs text-muted truncate">{sub}</div>}
    </div>
  );
}

/* ---------- followers by day ---------- */

export function FollowerLine({ points }: { points: { day: string; followers: number }[] }) {
  const { i, setI, fromPointer, fromKey } = useReadout(points.length);
  if (points.length < 2) {
    return <p className="m-0 text-sm text-muted">One day recorded so far. The line starts after the next 6:00am pull, with a new point every morning.</p>;
  }
  const vals = points.map((p) => p.followers);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const ts = ticks(lo, hi === lo ? lo + 10 : hi, false);
  const y0 = ts[0];
  const y1 = ts.at(-1)!;
  const X = (k: number) => PAD.l + (k / (points.length - 1)) * IW;
  const Y = (v: number) => PAD.t + IH - ((v - y0) / (y1 - y0 || 1)) * IH;
  const d = points.map((p, k) => `${k ? 'L' : 'M'}${X(k).toFixed(1)} ${Y(p.followers).toFixed(1)}`).join(' ');
  const sel = i ?? points.length - 1;
  const last = points.at(-1)!;

  return (
    <div className="flex flex-col gap-1">
      <Readout value={points[sel].followers.toLocaleString('en-IN')} label="followers" sub={shortLabel(points[sel].day)} />
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
        role="img"
        aria-label={`Followers from ${points[0].followers.toLocaleString('en-IN')} on ${shortLabel(points[0].day)} to ${last.followers.toLocaleString('en-IN')} on ${shortLabel(last.day)}`}
        tabIndex={0}
        onPointerMove={fromPointer}
        onPointerDown={fromPointer}
        onPointerLeave={() => setI(null)}
        onKeyDown={fromKey}
      >
        {ts.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} stroke={GRID} strokeWidth="1" />
            <text x={PAD.l - 6} y={Y(t) + 4} textAnchor="end" fontSize="10.5" fill={TEXT} style={{ fontVariantNumeric: 'tabular-nums' }}>
              {compact(t)}
            </text>
          </g>
        ))}
        <text x={PAD.l} y={H - 6} fontSize="10.5" fill={TEXT}>
          {shortLabel(points[0].day).slice(4)}
        </text>
        <text x={W - PAD.r} y={H - 6} textAnchor="end" fontSize="10.5" fill={TEXT}>
          {shortLabel(last.day).slice(4)}
        </text>
        <path d={`${d} L${X(points.length - 1)} ${PAD.t + IH} L${X(0)} ${PAD.t + IH} Z`} fill={SERIES} opacity="0.1" />
        <path d={d} fill="none" stroke={SERIES} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {i != null && <line x1={X(i)} x2={X(i)} y1={PAD.t} y2={PAD.t + IH} stroke={TEXT} strokeWidth="1" />}
        <circle cx={X(sel)} cy={Y(points[sel].followers)} r="4.5" fill={SERIES} stroke={SURFACE} strokeWidth="2" />
      </svg>
      <ChartTable head={['Day', 'Followers']} rows={[...points].reverse().map((p) => [shortLabel(p.day), p.followers.toLocaleString('en-IN')])} />
    </div>
  );
}

/* ---------- views per post, against the usual ---------- */

export interface BarDatum {
  date: string;
  views: number;
  firstLine?: string;
}

export function ViewsBars({ data, usual }: { data: BarDatum[]; usual: number | null }) {
  const { i, setI, fromPointer, fromKey } = useReadout(data.length);
  if (!data.length) return <p className="m-0 text-sm text-muted">No posts with numbers in this period yet.</p>;
  const hi = Math.max(...data.map((d) => d.views), usual ?? 0);
  const ts = ticks(0, hi, true);
  const top = ts.at(-1)!;
  const slot = IW / data.length;
  const bw = Math.max(2, Math.min(24, slot - 2));
  const X = (k: number) => PAD.l + k * slot + (slot - bw) / 2;
  const Y = (v: number) => PAD.t + IH - (v / top) * IH;
  const r = Math.min(4, bw / 2);
  const bar = (k: number, v: number) => {
    const x = X(k);
    const y = Y(v);
    const base = PAD.t + IH;
    const h = base - y;
    if (h < r) return `M${x} ${base}h${bw}v${-h}h${-bw}Z`;
    return `M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + bw - r}Q${x + bw} ${y} ${x + bw} ${y + r}V${base}Z`;
  };
  const sel = i != null ? data[i] : null;

  return (
    <div className="flex flex-col gap-1">
      {sel ? (
        <Readout
          value={compact(sel.views)}
          label={`views${usual ? ` · ${(sel.views / usual).toFixed(1)}× usual` : ''}`}
          sub={`${shortLabel(sel.date)}${sel.firstLine ? ` · ${sel.firstLine}` : ''}`}
        />
      ) : (
        <Readout value={usual != null ? compact(usual) : '–'} label="usual views per post" sub="Tap a bar for that post" />
      )}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
        role="img"
        aria-label={`Views for ${data.length} posts; usual ${usual != null ? compact(usual) : 'not known'}`}
        tabIndex={0}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - box.left) / box.width) * W - PAD.l;
          setI(Math.max(0, Math.min(data.length - 1, Math.floor(x / slot))));
        }}
        onPointerDown={fromPointer}
        onPointerLeave={() => setI(null)}
        onKeyDown={fromKey}
      >
        {ts.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} stroke={GRID} strokeWidth="1" />
            <text x={PAD.l - 6} y={Y(t) + 4} textAnchor="end" fontSize="10.5" fill={TEXT} style={{ fontVariantNumeric: 'tabular-nums' }}>
              {compact(t)}
            </text>
          </g>
        ))}
        {data.map((d, k) => (
          <path key={`${d.date}-${k}`} d={bar(k, d.views)} fill={SERIES} opacity={i == null || i === k ? 1 : 0.45} />
        ))}
        {usual != null && (
          <g>
            <line x1={PAD.l} x2={W - PAD.r} y1={Y(usual)} y2={Y(usual)} stroke="var(--color-ink-soft)" strokeWidth="1" />
            <text x={W - PAD.r + 4} y={Y(usual) + 4} fontSize="10.5" fill="var(--color-ink-soft)">
              usual
            </text>
          </g>
        )}
        <text x={PAD.l} y={H - 6} fontSize="10.5" fill={TEXT}>
          {shortLabel(data[0].date).slice(4)}
        </text>
        <text x={W - PAD.r} y={H - 6} textAnchor="end" fontSize="10.5" fill={TEXT}>
          {shortLabel(data.at(-1)!.date).slice(4)}
        </text>
      </svg>
      <ChartTable
        head={['Day', 'Views', 'First line']}
        rows={[...data].reverse().map((d) => [shortLabel(d.date), d.views.toLocaleString('en-IN'), d.firstLine ?? ''])}
      />
    </div>
  );
}

function ChartTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="text-xs text-muted">
      <summary className="cursor-pointer min-h-8 flex items-center">Show as a table</summary>
      <div className="max-h-56 overflow-auto mt-1">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} className="text-left font-medium py-1 pr-2 border-b border-line">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, k) => (
              <tr key={k}>
                {r.map((c, j) => (
                  <td key={j} className={`py-1 pr-2 border-b border-line text-ink-soft ${j === 1 ? 'tabular-nums whitespace-nowrap' : ''} ${j === 2 ? 'truncate max-w-40' : ''}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
