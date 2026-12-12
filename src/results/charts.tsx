// SVG charts for the Results page. Thin marks, recessive grid, one y-axis per chart,
// identity by colour + marker shape + legend, native <title> tooltips on every mark.
import { useState, type ReactNode } from 'react';
import type { AlgoId } from '../engine/settings';
import { ALGO_COLOR, ALGO_SHAPE, markerPath } from './colors';

export interface ResPoint {
  key: string; ri: number; ai: number; algo: AlgoId; seed: number;
  /** Values per displayed axis (raw units). */
  v: number[];
  nd: boolean;
  tip: string;
}

const pad = (a: number, b: number): [number, number] => { const d = (b - a || Math.abs(a) || 1) * 0.06; return [a - d, b + d]; };
export const short = (v: number) => {
  const a = Math.abs(v);
  return a >= 1e6 ? `${(v / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M` : a >= 1e4 ? `${(v / 1e3).toFixed(0)}k` : a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2);
};
const ticks = (a: number, b: number, n = 4) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const range = (xs: number[]) => pad(Math.min(...xs), Math.max(...xs));

export function Legend({ algos, extra }: { algos: AlgoId[]; extra?: ReactNode }) {
  return (
    <div className="ch-legend">
      {algos.map((a) => <span key={a}><svg width="12" height="12"><path d={markerPath(ALGO_SHAPE[a], 6, 6, 4.5)} fill={ALGO_COLOR[a]} /></svg>{a}</span>)}
      {extra}
    </div>
  );
}

function Mark({ p, x, y, r, sel, onPick }: { p: ResPoint; x: number; y: number; r: number; sel: boolean; onPick?: (p: ResPoint) => void }) {
  return (
    <g className={'mk' + (sel ? ' on' : '') + (p.nd ? ' nd' : '')} onClick={() => onPick?.(p)}>
      <circle cx={x} cy={y} r={r + 5} className="hit" />
      <path d={markerPath(ALGO_SHAPE[p.algo], x, y, sel ? r + 2 : r)} fill={ALGO_COLOR[p.algo]} />
      <title>{p.tip}</title>
    </g>
  );
}

/** Pairwise trade-off grid (lower triangle), pooled non-dominated points dark-edged. */
export function ScatterMatrix({ pts, labels, sel, onPick }: { pts: ResPoint[]; labels: string[]; sel: string | null; onPick(p: ResPoint): void }) {
  const k = labels.length, C = k <= 2 ? 300 : k === 3 ? 210 : 170, G = 26, L = 62, B = 30;
  const W = L + (k - 1) * (C + G), H = (k - 1) * (C + G) + B;
  const rg = labels.map((_, j) => range(pts.map((p) => p.v[j])));
  if (k < 2) return null;
  const cells: ReactNode[] = [];
  for (let r = 1; r < k; r++) for (let c = 0; c < r; c++) {
    const ox = L + c * (C + G), oy = (r - 1) * (C + G);
    const X = (v: number) => ox + ((v - rg[c][0]) / (rg[c][1] - rg[c][0] || 1)) * C, Y = (v: number) => oy + C - ((v - rg[r][0]) / (rg[r][1] - rg[r][0] || 1)) * C;
    cells.push(
      <g key={`${r}-${c}`}>
        <rect x={ox} y={oy} width={C} height={C} className="frame" />
        {ticks(rg[r][0], rg[r][1], 3).map((v, i) => <g key={'y' + i}><path d={`M${ox},${Y(v)}h${C}`} className="gl" />{c === 0 && <text x={ox - 4} y={Y(v) + 3} textAnchor="end">{short(v)}</text>}</g>)}
        {r === k - 1 && ticks(rg[c][0], rg[c][1], 3).slice(0, 3).map((v, i) => <text key={'x' + i} x={X(v)} y={oy + C + 12} textAnchor={i ? 'middle' : 'start'}>{short(v)}</text>)}
        {r === k - 1 && <text x={ox + C / 2} y={oy + C + 26} textAnchor="middle" className="axl">{labels[c]}</text>}
        {c === 0 && <text x={11} y={oy + C / 2} textAnchor="middle" className="axl" transform={`rotate(-90 11 ${oy + C / 2})`}>{labels[r]}</text>}
        {pts.filter((p) => !p.nd).map((p) => <Mark key={p.key} p={p} x={X(p.v[c])} y={Y(p.v[r])} r={3} sel={sel === p.key} onPick={onPick} />)}
        {pts.filter((p) => p.nd).map((p) => <Mark key={p.key} p={p} x={X(p.v[c])} y={Y(p.v[r])} r={4} sel={sel === p.key} onPick={onPick} />)}
      </g>,
    );
  }
  return <svg className="chart" viewBox={`0 0 ${W + 8} ${H + 4}`} style={{ maxWidth: W + 8 }}>{cells}</svg>;
}

/** Parallel coordinates: one polyline per solution over every objective (min-max scaled, lower = better). */
export function ParallelCoords({ pts, labels, fmt, sel, onPick, emphasis }: { pts: ResPoint[]; labels: string[]; fmt: (j: number, v: number) => string; sel: string | null; onPick(p: ResPoint): void; emphasis?: Set<string> }) {
  const [hover, setHover] = useState<string | null>(null);
  const k = labels.length, W = 1100, H = 320, P = { l: 90, r: 90, t: 34, b: 30 };
  const rg = labels.map((_, j) => { const xs = pts.map((p) => p.v[j]); return [Math.min(...xs), Math.max(...xs)] as [number, number]; });
  const X = (j: number) => P.l + (j * (W - P.l - P.r)) / Math.max(1, k - 1);
  const Y = (j: number, v: number) => P.t + ((v - rg[j][0]) / (rg[j][1] - rg[j][0] || 1)) * (H - P.t - P.b);
  const line = (p: ResPoint) => p.v.map((v, j) => `${j ? 'L' : 'M'}${X(j).toFixed(1)},${Y(j, v).toFixed(1)}`).join('');
  const order = [...pts].sort((a, b) => Number(a.key === sel || a.key === hover) - Number(b.key === sel || b.key === hover) || Number(!!emphasis?.has(a.key)) - Number(!!emphasis?.has(b.key)));
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`}>
      {labels.map((l, j) => (
        <g key={j}>
          <path d={`M${X(j)},${P.t}V${H - P.b}`} className="axis" />
          <text x={X(j)} y={14} textAnchor="middle" className="axl">{l}</text>
          <text x={X(j)} y={P.t - 4} textAnchor="middle">{fmt(j, rg[j][0])}</text>
          <text x={X(j)} y={H - P.b + 14} textAnchor="middle">{fmt(j, rg[j][1])}</text>
        </g>
      ))}
      {order.map((p) => {
        const on = p.key === sel || p.key === hover, em = emphasis?.has(p.key);
        return (
          <path key={p.key} d={line(p)} fill="none" stroke={ALGO_COLOR[p.algo]} strokeWidth={on ? 3 : em ? 1.8 : 1}
            opacity={on ? 1 : em ? 0.85 : sel || hover ? 0.15 : 0.45} className="pc-line"
            onMouseEnter={() => setHover(p.key)} onMouseLeave={() => setHover(null)} onClick={() => onPick(p)}><title>{p.tip}</title></path>
        );
      })}
    </svg>
  );
}

/** Seed-level endpoint dots per algorithm with a median bar (jitter is a fixed display offset). */
export function DotPlot({ groups, label, better }: { groups: { algo: AlgoId; values: { v: number; seed: number }[] }[]; label: string; better: 'high' | 'low' }) {
  const W = 520, rowH = 34, P = { l: 92, r: 16, t: 10, b: 34 }, H = P.t + groups.length * rowH + P.b;
  const all = groups.flatMap((g) => g.values.map((x) => x.v)).filter(Number.isFinite);
  if (!all.length) return null;
  const [a, b] = range(all);
  const X = (v: number) => P.l + ((v - a) / (b - a || 1)) * (W - P.l - P.r);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`}>
      {ticks(a, b).map((v, i) => <g key={i}><path d={`M${X(v)},${P.t}V${H - P.b}`} className="gl" /><text x={X(v)} y={H - P.b + 13} textAnchor="middle">{v.toFixed(3)}</text></g>)}
      <text x={(W + P.l) / 2} y={H - 4} textAnchor="middle" className="axl">{label} {better === 'high' ? '↑' : '↓'}</text>
      {groups.map((g, gi) => {
        const y = P.t + gi * rowH + rowH / 2, vs = g.values.filter((x) => Number.isFinite(x.v));
        const med = vs.map((x) => x.v).sort((p, q) => p - q);
        const m = med.length ? (med.length % 2 ? med[med.length >> 1] : (med[med.length / 2 - 1] + med[med.length / 2]) / 2) : NaN;
        return (
          <g key={g.algo}>
            <text x={P.l - 8} y={y + 4} textAnchor="end" className="lbl">{g.algo}</text>
            {Number.isFinite(m) && <path d={`M${X(m)},${y - 11}V${y + 11}`} className="median"><title>median {m.toFixed(4)}</title></path>}
            {vs.map((x, i) => {
              const jy = y + (((i * 7) % 11) - 5) * 1.4;
              return <g key={i} className="mk"><path d={markerPath(ALGO_SHAPE[g.algo], X(x.v), jy, 3.5)} fill={ALGO_COLOR[g.algo]} opacity={0.8} /><title>{`${g.algo} seed ${x.seed}: ${x.v.toFixed(4)}`}</title></g>;
            })}
          </g>
        );
      })}
    </svg>
  );
}

export interface PairedRow { algo: AlgoId; mean: number; lo: number; hi: number; w: number; l: number; t: number; p: number; holm: number }
/** Paired HV differences vs a reference algorithm with 95% bootstrap intervals (forest plot). */
export function PairedDiff({ rows, refName }: { rows: PairedRow[]; refName: string }) {
  const W = 520, rowH = 30, P = { l: 92, r: 16, t: 10, b: 34 }, H = P.t + rows.length * rowH + P.b;
  const ext = Math.max(0.01, ...rows.flatMap((r) => [Math.abs(r.lo), Math.abs(r.hi)]).filter(Number.isFinite)) * 1.1;
  const X = (v: number) => P.l + ((v + ext) / (2 * ext)) * (W - P.l - P.r);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`}>
      {ticks(-ext, ext).map((v, i) => <g key={i}><path d={`M${X(v)},${P.t}V${H - P.b}`} className={Math.abs(v) < 1e-12 ? 'zero' : 'gl'} /><text x={X(v)} y={H - P.b + 13} textAnchor="middle">{v >= 0 ? '+' : ''}{v.toFixed(2)}</text></g>)}
      <text x={(W + P.l) / 2} y={H - 4} textAnchor="middle" className="axl">ΔHV − {refName}</text>
      {rows.map((r, i) => {
        const y = P.t + i * rowH + rowH / 2;
        return (
          <g key={r.algo}>
            <text x={P.l - 8} y={y + 4} textAnchor="end" className="lbl">{r.algo}{r.holm < 0.05 ? ' *' : ''}</text>
            <path d={`M${X(r.lo)},${y}H${X(r.hi)}`} stroke={ALGO_COLOR[r.algo]} strokeWidth={2} />
            <g className="mk"><path d={markerPath(ALGO_SHAPE[r.algo], X(r.mean), y, 5)} fill={ALGO_COLOR[r.algo]} />
              <title>{`${r.algo}: ${r.mean >= 0 ? '+' : ''}${r.mean.toFixed(4)} [${r.lo.toFixed(4)}, ${r.hi.toFixed(4)}] · W/L/T ${r.w}/${r.l}/${r.t} · p=${r.p.toPrecision(3)} · Holm p=${r.holm.toPrecision(3)}`}</title></g>
          </g>
        );
      })}
    </svg>
  );
}

/** Diverging heatmap (blue −1 … grey 0 … red +1) with the value printed in each cell. */
export function Heatmap({ labels, m, note }: { labels: string[]; m: (number | null)[][]; note?: (i: number, j: number) => string }) {
  const C = 100, L = 112, T = 22, n = labels.length, W = L + n * C, H = T + n * C;
  const col = (v: number) => {
    const g = [200, 200, 200], hi = v >= 0 ? [214, 69, 65] : [42, 120, 214], k = Math.min(1, Math.abs(v));
    return `rgb(${g.map((c, i) => Math.round(c + (hi[i] - c) * k)).join(',')})`;
  };
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: W }}>
      {labels.map((l, i) => <g key={i}><text x={L + i * C + C / 2} y={14} textAnchor="middle" className="lbl">{l}</text><text x={L - 6} y={T + i * C + C / 2 + 4} textAnchor="end" className="lbl">{l}</text></g>)}
      {m.map((row, i) => row.map((v, j) => (
        <g key={`${i}-${j}`}>
          <rect x={L + j * C + 1} y={T + i * C + 1} width={C - 2} height={C - 2} rx={4} fill={v == null || !Number.isFinite(v) ? 'var(--surface-2)' : col(v)} />
          <text x={L + j * C + C / 2} y={T + i * C + C / 2 + 4} textAnchor="middle" className="cell-v">{v == null || !Number.isFinite(v) ? '—' : v.toFixed(2)}</text>
          <title>{`${labels[i]} × ${labels[j]}: ${v == null || !Number.isFinite(v) ? 'n/a' : v.toFixed(3)}${note ? ' · ' + note(i, j) : ''}`}</title>
        </g>
      )))}
    </svg>
  );
}

export interface Series { name: string; color: string; pts: { x: number; y: number }[]; band?: { x: number; lo: number; hi: number }[]; dash?: boolean }
/** Line chart with optional min–max bands, crosshair tooltip and a playhead. */
export function LineChart({ series, xLabel, yLabel, fmtX, fmtY, step, playhead, height = 220, xTicks }: {
  series: Series[]; xLabel: string; yLabel: string; fmtX?: (v: number) => string; fmtY?: (v: number) => string;
  step?: boolean; playhead?: number; height?: number; xTicks?: number[];
}) {
  const [hx, setHx] = useState<number | null>(null);
  const W = 520, H = height, P = { l: 54, r: 14, t: 12, b: 34 };
  const xs = series.flatMap((s) => s.pts.map((p) => p.x)), ys = series.flatMap((s) => [...s.pts.map((p) => p.y), ...(s.band ?? []).flatMap((b) => [b.lo, b.hi])]);
  if (!xs.length) return null;
  const intY = ys.every(Number.isInteger);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(0, ...ys), y1 = intY ? Math.max(1, ...ys) : Math.max(...ys) * 1.06 || 1;
  const yStep = intY ? Math.max(1, Math.ceil((y1 - y0) / 5)) : 0;
  const yTicks = intY ? Array.from({ length: Math.floor((y1 - y0) / yStep) + 1 }, (_, i) => y0 + i * yStep) : ticks(y0, y1);
  const X = (v: number) => P.l + ((v - x0) / (x1 - x0 || 1)) * (W - P.l - P.r), Y = (v: number) => H - P.b - ((v - y0) / (y1 - y0 || 1)) * (H - P.t - P.b);
  const fy = fmtY ?? short, fx = fmtX ?? short;
  const path = (pts: { x: number; y: number }[]) => pts.map((p, i) => (i ? (step ? `H${X(p.x).toFixed(1)}V${Y(p.y).toFixed(1)}` : `L${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`) : `M${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`)).join('');
  const near = (s: Series, x: number) => { let best = s.pts[0]; for (const p of s.pts) if (p.x <= x) best = p; return best; };
  return (
    <div className="lc">
      <svg className="chart" viewBox={`0 0 ${W} ${H}`}
        onMouseMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHx(Math.max(x0, Math.min(x1, x0 + ((px - P.l) / (W - P.l - P.r)) * (x1 - x0)))); }}
        onMouseLeave={() => setHx(null)}>
        {yTicks.map((v, i) => <g key={i}><path d={`M${P.l},${Y(v)}H${W - P.r}`} className="gl" /><text x={P.l - 4} y={Y(v) + 3} textAnchor="end">{fy(v)}</text></g>)}
        {(xTicks ?? ticks(x0, x1)).map((v, i) => <text key={i} x={X(v)} y={H - P.b + 13} textAnchor="middle">{fx(v)}</text>)}
        <text x={(W + P.l) / 2} y={H - 4} textAnchor="middle" className="axl">{xLabel}</text>
        <text x={12} y={(H - P.b) / 2} textAnchor="middle" className="axl" transform={`rotate(-90 12 ${(H - P.b) / 2})`}>{yLabel}</text>
        {series.map((s, i) => s.band && <path key={'b' + i} d={s.band.map((b, k) => `${k ? 'L' : 'M'}${X(b.x)},${Y(b.hi)}`).join('') + s.band.slice().reverse().map((b) => `L${X(b.x)},${Y(b.lo)}`).join('') + 'Z'} fill={s.color} opacity={0.12} />)}
        {series.map((s, i) => <path key={i} d={path(s.pts)} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dash ? '5 4' : undefined} />)}
        {playhead != null && <path d={`M${X(playhead)},${P.t}V${H - P.b}`} className="playhead" />}
        {hx != null && <g><path d={`M${X(hx)},${P.t}V${H - P.b}`} className="cross" />{series.map((s, i) => { const p = near(s, hx); return p && <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />; })}</g>}
      </svg>
      {hx != null && (
        <div className="lc-tip">
          <b>{fx(hx)}</b>
          {series.map((s, i) => { const p = near(s, hx); return p && <span key={i}><i style={{ background: s.color }} />{s.name}: {fy(p.y)}</span>; })}
        </div>
      )}
      {series.length > 1 && <div className="ch-legend">{series.map((s, i) => <span key={i}><i className="sw" style={{ background: s.color }} />{s.name}</span>)}</div>}
    </div>
  );
}

/** Horizontal bars (e.g. cost breakdown) with values labelled at the bar end. */
export function HBars({ rows, fmt }: { rows: { label: string; value: number; color?: string }[]; fmt: (v: number) => string }) {
  const W = 520, rowH = 26, L = 150, H = rows.length * rowH + 6, max = Math.max(1e-9, ...rows.map((r) => r.value));
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`}>
      {rows.map((r, i) => {
        const w = Math.max(2, (r.value / max) * (W - L - 90));
        return (
          <g key={i} transform={`translate(0,${i * rowH + 3})`}>
            <text x={L - 8} y={rowH / 2 + 2} textAnchor="end" className="lbl">{r.label}</text>
            <rect x={L} y={4} width={w} height={rowH - 10} rx={4} fill={r.color ?? 'var(--chart-1)'}><title>{`${r.label}: ${fmt(r.value)}`}</title></rect>
            <text x={L + w + 6} y={rowH / 2 + 2} className="val">{fmt(r.value)}</text>
          </g>
        );
      })}
    </svg>
  );
}
