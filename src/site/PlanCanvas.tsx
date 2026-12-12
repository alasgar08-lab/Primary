import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import { angleDeg, bounds, dist, mid, orientedRect, parseTyped, polar, polygonArea, polylineLength, rectFrom, sub } from './geom';
import { toLocal, toSurvey, utmToLatLon } from './georef';
import { snapPoint, type Snap, type SnapSource } from './snap';
import { layerDef, type LayerId, type Shape, type Vec2 } from './types';
import { bayRoutes, holdRoutes } from './routes';

export type Tool = 'select' | 'line' | 'rect' | 'point' | 'measure' | 'pan';

interface View { cx: number; cy: number; zoom: number }
interface Props {
  tool: Tool;
  activeLayer: LayerId;
  selectedId: string | null;
  onSelect(id: string | null): void;
  /** Building outlines: one region (even-odd rings: outer CCW, holes CW) per element. */
  footprints: Vec2[][][];
  candidates: Vec2[];
  /** Set by the parent to receive the next clicked point (e.g. two-point calibration). */
  pickRequest: ((p: Vec2) => void) | null;
  onToolDone?(): void;
}

const PX_TOL = 10;
const GRID_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const uid = () => Math.random().toString(36).slice(2, 10);
const f2 = (n: number) => n.toFixed(2);
const f3 = (n: number) => n.toFixed(3);

export function PlanCanvas({ tool, activeLayer, selectedId, onSelect, footprints: regions, candidates, pickRequest, onToolDone }: Props) {
  const footprints = useMemo(() => regions.flat(), [regions]); // rings
  const { t } = useTranslation();
  const site = useApp((s) => s.project!.site);
  const updateSite = useApp((s) => s.updateSite);
  const checkpoint = useApp((s) => s.checkpointSite);
  const undo = useApp((s) => s.undoSite);
  const redo = useApp((s) => s.redoSite);
  const page = useApp((s) => s.page);
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ cx: 0, cy: 0, zoom: 4 });
  const [pts, setPts] = useState<Vec2[]>([]);
  const [hover, setHover] = useState<Snap | null>(null);
  const [rawCursor, setRawCursor] = useState<Vec2 | null>(null);
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState(false);
  const [measure, setMeasure] = useState<Vec2[]>([]);
  const [snapOn, setSnapOn] = useState(true);
  const drag = useRef<null | { kind: 'pan'; sx: number; sy: number; v: View } | { kind: 'vertex'; id: string; index: number; insert: boolean } | { kind: 'move'; id: string; start: Vec2; orig: Vec2[] }>(null);
  const spaceDown = useRef(false);
  const fitted = useRef(false);

  const hidden = useMemo(() => new Set(site.hiddenLayers), [site.hiddenLayers]);
  // Truck routes per bay (in from the nearest entry gate, out to the nearest exit gate), by road only.
  const routes = useMemo(() => bayRoutes({ site }), [site]);
  const truckLen = useApp((s) => s.project!.logistics.truckLengthM);
  const holdR = useMemo(() => holdRoutes({ site, logistics: { truckLengthM: truckLen } }), [site, truckLen]);
  const visibleShapes = useMemo(() => site.shapes.filter((s) => !hidden.has(s.layer)), [site.shapes, hidden]);
  const kind = layerDef(activeLayer).kind;
  const drawing = (tool === 'line' || tool === 'rect' || tool === 'point') && pts.length > 0;

  // ---- view transform ----
  const toScreen = useCallback((p: Vec2): Vec2 => [(p[0] - view.cx) * view.zoom + size.w / 2, size.h / 2 - (p[1] - view.cy) * view.zoom], [view, size]);
  const toWorld = useCallback((sx: number, sy: number): Vec2 => [(sx - size.w / 2) / view.zoom + view.cx, (size.h / 2 - sy) / view.zoom + view.cy], [view, size]);
  const path = (p: Vec2[], closed: boolean) => p.map((q, i) => { const [x, y] = toScreen(q); return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`; }).join('') + (closed ? 'Z' : '');

  useLayoutEffect(() => {
    const el = host.current!;
    // Ignore zero sizes while the page is hidden so the first fit uses real dimensions.
    const ro = new ResizeObserver(() => { if (el.clientWidth > 0 && el.clientHeight > 0) setSize({ w: el.clientWidth, h: el.clientHeight }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitAll = useCallback(() => {
    const all = [...footprints.flat(), ...site.shapes.flatMap((s) => s.points)];
    if (!all.length) { setView({ cx: 0, cy: 0, zoom: 4 }); return; }
    const { min, max } = bounds(all);
    const w = Math.max(max[0] - min[0], 10), h = Math.max(max[1] - min[1], 10);
    setView({ cx: (min[0] + max[0]) / 2, cy: (min[1] + max[1]) / 2, zoom: Math.min(size.w / (w * 1.25), size.h / (h * 1.25)) });
  }, [footprints, site.shapes, size]);
  useEffect(() => { if (!fitted.current && size.w > 100 && (footprints.length || site.shapes.length)) { fitted.current = true; fitAll(); } }, [size, footprints, site.shapes, fitAll]);

  // ---- snapping sources ----
  const snapSrc = useMemo<SnapSource>(() => ({
    lines: visibleShapes.filter((s) => s.points.length > 1).map((s) => ({ pts: s.points, closed: layerDef(s.layer).kind === 'polygon' })),
    vertices: [...footprints.flat(), ...visibleShapes.filter((s) => s.points.length === 1).map((s) => s.points[0])],
  }), [visibleShapes, footprints]);

  const doSnap = useCallback((raw: Vec2, from: Vec2 | null, exclude?: string): Snap => {
    const src = exclude ? { ...snapSrc, lines: visibleShapes.filter((s) => s.id !== exclude && s.points.length > 1).map((s) => ({ pts: s.points, closed: layerDef(s.layer).kind === 'polygon' })) } : snapSrc;
    return snapPoint(raw, src, { tol: PX_TOL / view.zoom, grid: site.settings.snapGrid, from, alignTo: pts, disabled: !snapOn });
  }, [snapSrc, visibleShapes, view.zoom, site.settings.snapGrid, pts, snapOn]);

  // ---- commit helpers ----
  const commit = useCallback((points: Vec2[]) => {
    const def = layerDef(activeLayer);
    const shape: Shape = { id: uid(), layer: activeLayer, points, props: { ...def.defaults } };
    updateSite((s) => ({ ...s, shapes: [...s.shapes, shape], hiddenLayers: s.hiddenLayers.filter((l) => l !== activeLayer) }));
    onSelect(shape.id);
    setPts([]); setTyped('');
  }, [activeLayer, updateSite, onSelect]);

  const addPoint = useCallback((p: Vec2) => {
    if (pickRequest) { pickRequest(p); return; }
    if (tool === 'measure') { setMeasure((m) => (m.length >= 2 ? [p] : [...m, p])); return; }
    if (tool === 'point' || kind === 'point') { commit([p]); return; }
    if (tool === 'rect') {
      if (!pts.length) setPts([p]);
      else if (dist(pts[0], p) > 1e-6) commit(rectFrom(pts[0], p));
      return;
    }
    if (tool === 'line') {
      if (kind === 'polygon' && pts.length >= 3 && dist(p, pts[0]) <= PX_TOL / view.zoom) { commit(pts); return; }
      if (pts.length && dist(p, pts[pts.length - 1]) < 1e-6) return;
      setPts([...pts, p]);
    }
  }, [pickRequest, tool, kind, pts, commit, view.zoom]);

  const finish = useCallback(() => {
    if (tool !== 'line') return;
    if (kind === 'polygon' && pts.length >= 3) commit(pts);
    else if (kind === 'polyline' && pts.length >= 2) commit(pts);
  }, [tool, kind, pts, commit]);

  const applyTyped = useCallback(() => {
    const v = parseTyped(typed);
    const bad = () => { setTypedError(true); window.setTimeout(() => setTypedError(false), 600); };
    if (!v) return bad();
    const last = pts[pts.length - 1] ?? null;
    const aim = hover?.point ?? rawCursor;
    let p: Vec2 | null = null;
    if (v.kind === 'survey') p = toLocal(site.georef, [v.e, v.n]);
    else if (tool === 'rect' && last && v.kind === 'pair') {
      const sx = aim && aim[0] < last[0] ? -1 : 1, sy = aim && aim[1] < last[1] ? -1 : 1;
      p = [last[0] + sx * Math.abs(v.a), last[1] + sy * Math.abs(v.b)];
    } else if (!last || tool === 'point' || tool === 'measure') {
      if (v.kind === 'pair') p = [v.a, v.b];
      else if (v.kind === 'offset' && last) p = [last[0] + v.dx, last[1] + v.dy];
    } else if (v.kind === 'length') {
      if (!aim || dist(aim, last) < 1e-9) return bad();
      p = polar(last, v.length, angleDeg(last, aim));
    } else if (v.kind === 'polar') p = polar(last, v.length, v.angle);
    else if (v.kind === 'offset') p = [last[0] + v.dx, last[1] + v.dy];
    else if (v.kind === 'pair') p = [last[0] + v.a, last[1] + v.b];
    if (!p) return bad();
    setTyped('');
    addPoint(p);
  }, [typed, pts, hover, rawCursor, site.georef, tool, addPoint]);

  // Reset drawing when tool/layer changes.
  useEffect(() => { setPts([]); setTyped(''); if (tool !== 'measure') setMeasure([]); }, [tool, activeLayer]);

  // ---- keyboard ----
  useEffect(() => {
    if (page !== 'site') return;
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'SELECT' || tgt.tagName === 'TEXTAREA')) return;
      if (e.key === ' ') { spaceDown.current = e.type === 'keydown'; return; }
      if (e.type !== 'keydown') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const typingTool = tool === 'line' || tool === 'rect' || tool === 'point' || tool === 'measure';
      if (typingTool && /^[0-9.,;<@=\-]$/.test(e.key)) { e.preventDefault(); setTyped((s) => s + e.key); return; }
      if (e.key === 'Enter') { e.preventDefault(); if (typed) applyTyped(); else finish(); return; }
      if (e.key === 'Backspace') { e.preventDefault(); if (typed) setTyped((s) => s.slice(0, -1)); else setPts((p) => p.slice(0, -1)); return; }
      if (e.key === 'Escape') {
        if (typed) setTyped(''); else if (pts.length) setPts([]); else if (measure.length) setMeasure([]); else { onSelect(null); onToolDone?.(); }
        return;
      }
      if ((e.key === 'Delete') && selectedId) { updateSite((s) => ({ ...s, shapes: s.shapes.filter((x) => x.id !== selectedId) })); onSelect(null); return; }
      if (e.key.toLowerCase() === 'f') fitAll();
      if (e.key.toLowerCase() === 's') setSnapOn((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); };
  }, [page, tool, typed, pts, measure, selectedId, applyTyped, finish, undo, redo, updateSite, onSelect, onToolDone, fitAll]);

  // ---- pointer ----
  const local = (e: React.PointerEvent | React.WheelEvent | React.MouseEvent): [number, number] => {
    const r = host.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const onWheel = (e: React.WheelEvent) => {
    const [sx, sy] = local(e);
    const before = toWorld(sx, sy);
    const zoom = Math.max(0.05, Math.min(500, view.zoom * Math.exp(-e.deltaY * 0.0015)));
    setView({ zoom, cx: before[0] - (sx - size.w / 2) / zoom, cy: before[1] - (size.h / 2 - sy) / zoom });
  };

  const onDown = (e: React.PointerEvent) => {
    const [sx, sy] = local(e);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    if (e.button === 1 || e.button === 2 || tool === 'pan' || spaceDown.current) { drag.current = { kind: 'pan', sx, sy, v: view }; return; }
    if (e.button !== 0) return;
    const hit = (e.target as Element).closest('[data-handle]') as HTMLElement | SVGElement | null;
    if (tool === 'select') {
      if (hit) {
        const id = hit.getAttribute('data-shape')!, index = Number(hit.getAttribute('data-index')), insert = hit.getAttribute('data-handle') === 'mid';
        if (e.altKey && !insert) {
          updateSite((s) => ({ ...s, shapes: s.shapes.map((x) => x.id === id && x.points.length > (layerDef(x.layer).kind === 'polygon' ? 3 : 2) ? { ...x, points: x.points.filter((_, i) => i !== index) } : x) }));
          return;
        }
        checkpoint();
        if (insert) updateSite((s) => ({ ...s, shapes: s.shapes.map((x) => x.id === id ? { ...x, points: [...x.points.slice(0, index + 1), mid(x.points[index], x.points[(index + 1) % x.points.length]), ...x.points.slice(index + 1)] } : x) }), false);
        drag.current = { kind: 'vertex', id, index: insert ? index + 1 : index, insert };
        return;
      }
      const shapeEl = (e.target as Element).closest('[data-shape-body]');
      if (shapeEl) {
        const id = shapeEl.getAttribute('data-shape-body')!;
        onSelect(id);
        const s = site.shapes.find((x) => x.id === id);
        if (s) { checkpoint(); drag.current = { kind: 'move', id, start: toWorld(sx, sy), orig: s.points }; }
        return;
      }
      onSelect(null);
      return;
    }
    const raw = toWorld(sx, sy);
    addPoint(hover?.point ?? raw);
  };

  const onMove = (e: React.PointerEvent) => {
    const [sx, sy] = local(e);
    const raw = toWorld(sx, sy);
    setRawCursor(raw);
    const d = drag.current;
    if (d?.kind === 'pan') { setView({ ...d.v, cx: d.v.cx - (sx - d.sx) / view.zoom, cy: d.v.cy + (sy - d.sy) / view.zoom }); return; }
    if (d?.kind === 'vertex') {
      const sh = site.shapes.find((x) => x.id === d.id);
      const neighbour = sh && sh.points.length > 1 ? sh.points[(d.index + sh.points.length - 1) % sh.points.length] : null;
      const sn = doSnap(raw, neighbour, d.id);
      setHover(sn);
      updateSite((s) => ({ ...s, shapes: s.shapes.map((x) => x.id === d.id ? { ...x, points: x.points.map((q, i) => (i === d.index ? sn.point : q)) } : x) }), false);
      return;
    }
    if (d?.kind === 'move') {
      const delta = sub(raw, d.start);
      const g = site.settings.snapGrid;
      const dd: Vec2 = snapOn && g > 0 ? [Math.round(delta[0] / g) * g, Math.round(delta[1] / g) * g] : delta;
      updateSite((s) => ({ ...s, shapes: s.shapes.map((x) => x.id === d.id ? { ...x, points: d.orig.map((q) => [q[0] + dd[0], q[1] + dd[1]] as Vec2) } : x) }), false);
      return;
    }
    if (tool === 'select' || tool === 'pan') { setHover(null); return; }
    const from = tool === 'measure' ? (measure.length === 1 ? measure[0] : null) : pts[pts.length - 1] ?? null;
    setHover(doSnap(raw, from));
  };

  const onUp = () => { drag.current = null; };

  // ---- rendering ----
  const gridStep = GRID_STEPS.find((s) => s * view.zoom >= 22) ?? 1000;
  const gridLines = useMemo(() => {
    const out: { d: string; major: boolean }[] = [];
    const [x0, y1] = toWorld(0, 0), [x1, y0] = toWorld(size.w, size.h);
    for (let x = Math.floor(x0 / gridStep) * gridStep; x <= x1; x += gridStep) {
      const [sx] = toScreen([x, 0]);
      out.push({ d: `M${sx.toFixed(1)},0V${size.h}`, major: Math.abs(Math.round(x / gridStep) % 5) === 0 });
    }
    for (let y = Math.floor(y0 / gridStep) * gridStep; y <= y1; y += gridStep) {
      const [, sy] = toScreen([0, y]);
      out.push({ d: `M0,${sy.toFixed(1)}H${size.w}`, major: Math.abs(Math.round(y / gridStep) % 5) === 0 });
    }
    return out;
  }, [gridStep, toWorld, toScreen, size]);

  const footprintPath = useMemo(() => footprints.map((p) => path(p, true)).join(''), [footprints, view, size]); // eslint-disable-line react-hooks/exhaustive-deps

  const cursor = hover?.point ?? rawCursor;
  const last = pts[pts.length - 1];
  let preview: Vec2[] | null = null;
  if (cursor && pts.length && (tool === 'line' || tool === 'rect')) preview = tool === 'rect' ? rectFrom(pts[0], cursor) : [...pts, cursor];
  const segLen = cursor && last && tool === 'line' ? dist(last, cursor) : null;
  const segAng = cursor && last && tool === 'line' ? angleDeg(last, cursor) : null;
  const survey = cursor ? toSurvey(site.georef, cursor) : null;
  const ll = survey && site.georef.source !== 'none' ? utmToLatLon(site.georef.crs, survey[0], survey[1]) : null;
  const northAngle = -site.georef.rotationDeg; // survey north relative to local +Y, degrees CW on screen

  const vcbLabel = tool === 'rect' && pts.length ? t('site.vcb.dims') : tool === 'line' && pts.length ? t('site.vcb.length') : t('site.vcb.coord');
  const cursorStyle = tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair';

  return (
    <div ref={host} className="plan" style={{ cursor: cursorStyle }}
      onWheel={onWheel} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => { setHover(null); setRawCursor(null); }}
      onDoubleClick={() => finish()} onContextMenu={(e) => e.preventDefault()}>
      <svg width={size.w} height={size.h}>
        <g className="grid">{gridLines.map((g, i) => <path key={i} d={g.d} className={g.major ? 'major' : ''} />)}</g>
        {(() => { const [ox, oy] = toScreen([0, 0]); return <g className="origin"><path d={`M${ox - 8},${oy}H${ox + 30}`} className="ax-x" /><path d={`M${ox},${oy + 8}V${oy - 30}`} className="ax-y" /></g>; })()}
        <path d={footprintPath} className="footprint" />
        {visibleShapes.map((s) => <ShapeView key={s.id} s={s} sel={s.id === selectedId} path={path} toScreen={toScreen} zoom={view.zoom} />)}
        <g className="truck-routes">
          {routes.map((r, i) => (
            <g key={i}>
              {r.in && <path d={path(r.in.points, false)} className="route-in" />}
              {r.out && <path d={path(r.out.points, false)} className="route-out" />}
              {(!r.in || !r.out) && (() => { const [x, y] = toScreen(r.pos); return <g className="route-bad"><circle cx={x} cy={y} r={11} /><text x={x} y={y + 4} textAnchor="middle">!</text><title>{t('site.routeBad', { bay: r.bay, dir: [!r.in ? t('site.routeNoIn') : '', !r.out ? t('site.routeNoOut') : ''].filter(Boolean).join(', ') })}</title></g>; })()}
            </g>
          ))}
          {holdR.map((h, i) => {
            const ok = !!h.in && h.bays > 0 && h.capacity > 0, [x, y] = toScreen(h.entry);
            return (
              <g key={'h' + i}>
                {h.in && <path d={path(h.in.points, false)} className="route-in" />}
                {ok
                  ? <g className="hold-entry"><circle cx={x} cy={y} r={9} /><text x={x} y={y + 4} textAnchor="middle">{h.capacity}</text><title>{t('site.holdOk', { name: h.name, n: h.capacity })}</title></g>
                  : <g className="route-bad"><circle cx={x} cy={y} r={11} /><text x={x} y={y + 4} textAnchor="middle">!</text><title>{t('site.holdBad', { name: h.name })}</title></g>}
              </g>
            );
          })}
        </g>
        <g className="cands">{candidates.map((p, i) => { const [x, y] = toScreen(p); return <circle key={i} cx={x} cy={y} r={2} />; })}</g>
        {selectedId && tool === 'select' && (() => {
          const s = site.shapes.find((x) => x.id === selectedId);
          if (!s || hidden.has(s.layer)) return null;
          const closed = layerDef(s.layer).kind === 'polygon';
          return (
            <g className="handles">
              {s.points.length > 1 && s.points.map((p, i) => (i < s.points.length - 1 || closed) && (() => { const [x, y] = toScreen(mid(p, s.points[(i + 1) % s.points.length])); return <circle key={'m' + i} cx={x} cy={y} r={4} className="mid" data-handle="mid" data-shape={s.id} data-index={i} />; })())}
              {s.points.map((p, i) => { const [x, y] = toScreen(p); return <rect key={i} x={x - 5} y={y - 5} width={10} height={10} data-handle="v" data-shape={s.id} data-index={i} />; })}
            </g>
          );
        })()}
        {preview && <path d={path(preview, tool === 'rect' || (kind === 'polygon' && preview.length > 2))} className="preview" style={{ stroke: layerDef(activeLayer).color }} />}
        {pts.map((p, i) => { const [x, y] = toScreen(p); return <circle key={i} cx={x} cy={y} r={3.5} className="pt" />; })}
        {hover?.guides.map(([a, b], i) => <path key={i} d={path([a, b], false)} className={'guide ' + hover.kind} />)}
        {measure.length > 0 && cursor && (() => {
          const a = measure[0], b = measure[1] ?? cursor;
          const [mx, my] = toScreen(mid(a, b));
          return <g className="measure"><path d={path([a, b], false)} /><text x={mx + 6} y={my - 6}>{f3(dist(a, b))} m · {angleDeg(a, b).toFixed(1)}°</text></g>;
        })()}
        {hover && hover.kind !== 'none' && (() => { const [x, y] = toScreen(hover.point); return <g className={'snap ' + hover.kind}><circle cx={x} cy={y} r={6} /><text x={x + 9} y={y - 9}>{t(`site.snap.${hover.kind}`)}</text></g>; })()}
        {segLen != null && cursor && last && (() => { const [x, y] = toScreen(mid(last, cursor)); return <text x={x + 8} y={y + 16} className="dim">{f2(segLen)} m · {segAng!.toFixed(1)}°</text>; })()}
        {(() => { const cx = size.w - 34, cy = 40; return (
          <g className="north" transform={`translate(${cx},${cy}) rotate(${northAngle})`}>
            <circle r={16} /><path d="M0,-13L5,6L0,2L-5,6Z" /><text y={-19} textAnchor="middle">N</text>
          </g>
        ); })()}
        <ScaleBar zoom={view.zoom} h={size.h} />
      </svg>

      <div className="plan-status">
        <span className="mono">X {cursor ? f3(cursor[0]) : '—'}  Y {cursor ? f3(cursor[1]) : '—'}</span>
        {site.georef.source !== 'none' && <span className="mono">E {survey ? f3(survey[0]) : '—'}  N {survey ? f3(survey[1]) : '—'}</span>}
        {ll && <span className="mono muted">{ll.lat.toFixed(6)}°, {ll.lon.toFixed(6)}°</span>}
        <button className={'chip' + (snapOn ? ' on' : '')} onClick={() => setSnapOn((v) => !v)} title="S">{t('site.snapToggle')}</button>
        <span className="spacer" />
        <label className={'vcb' + (typedError ? ' err' : '')} title={t('site.vcb.hint')}>
          <span>{vcbLabel}</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyTyped(); } }} placeholder={drawing ? '12.5 · 10<30 · @3,4' : 'x,y · =E,N'} />
        </label>
      </div>
      {pickRequest && <div className="plan-banner">{t('site.pickPoint')}</div>}
    </div>
  );
}

function ShapeView({ s, sel, path, toScreen, zoom }: { s: Shape; sel: boolean; path: (p: Vec2[], c: boolean) => string; toScreen: (p: Vec2) => Vec2; zoom: number }) {
  const def = layerDef(s.layer);
  const style = { ['--c' as string]: def.color } as React.CSSProperties;
  const cls = `shape ${s.layer}${sel ? ' sel' : ''}`;
  if (def.kind === 'point') {
    const p = s.points[0];
    const [x, y] = toScreen(p);
    if (s.layer === 'bay') {
      const r = orientedRect(p, s.props.length ?? 15, s.props.bayWidth ?? 3.5, s.props.headingDeg ?? 0);
      const tip = toScreen(polar(p, (s.props.length ?? 15) / 2, s.props.headingDeg ?? 0));
      return <g className={cls} style={style} data-shape-body={s.id}><path d={path(r, true)} /><path d={`M${x},${y}L${tip[0]},${tip[1]}`} className="dir" />{s.props.name && <text x={x} y={y - 6} textAnchor="middle">{s.props.name}</text>}</g>;
    }
    const tip = toScreen(polar(p, 22 / zoom, s.props.headingDeg ?? 90));
    return <g className={cls} style={style} data-shape-body={s.id}><circle cx={x} cy={y} r={7} /><path d={`M${x},${y}L${tip[0]},${tip[1]}`} className="dir" /><text x={x + 10} y={y + 4}>{s.props.name ?? 'Gate'}{s.props.gateUse === 'in' ? ' ▸IN' : s.props.gateUse === 'out' ? ' OUT▸' : ''}</text></g>;
  }
  const closed = def.kind === 'polygon';
  const c = closed && s.points.length > 2 ? toScreen(centroid(s.points)) : s.points.length ? toScreen(s.points[Math.floor((s.points.length - 1) / 2)]) : [0, 0];
  const metric = closed ? `${polygonArea(s.points).toFixed(1)} m²` : `${polylineLength(s.points).toFixed(1)} m`;
  return (
    <g className={cls} style={style} data-shape-body={s.id}>
      {s.layer === 'road' && <path d={path(s.points, false)} className="road-body" style={{ strokeWidth: Math.max(2, (s.props.width ?? 7) * zoom) }} />}
      <path d={path(s.points, closed)} className="outline" />
      {s.layer === 'road' && s.props.oneWay && <path className="road-arrows" d={roadArrows(s.points.map(toScreen))} />}
      <text x={c[0]} y={c[1]} textAnchor="middle" className="label">{s.props.name && <tspan x={c[0]} dy="-0.2em">{s.props.name}</tspan>}<tspan x={c[0]} dy={s.props.name ? '1.2em' : '0.35em'} className="metric">{metric}</tspan></text>
    </g>
  );
}

/** Chevrons every ~60 px along a one-way road (screen points), pointing in the drawn direction. */
function roadArrows(pts: Vec2[]): string {
  let d = '';
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 24) continue;
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, n = Math.max(1, Math.floor(L / 60));
    for (let k = 0; k < n; k++) {
      const s = (L * (k + 0.5)) / n, x = a[0] + ux * s, y = a[1] + uy * s;
      d += `M${(x - ux * 5 - uy * 5).toFixed(1)},${(y - uy * 5 + ux * 5).toFixed(1)}L${(x + ux * 3).toFixed(1)},${(y + uy * 3).toFixed(1)}L${(x - ux * 5 + uy * 5).toFixed(1)},${(y - uy * 5 - ux * 5).toFixed(1)}`;
    }
  }
  return d;
}

function centroid(pts: Vec2[]): Vec2 {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    a += f; cx += (pts[j][0] + pts[i][0]) * f; cy += (pts[j][1] + pts[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) { const b = bounds(pts); return mid(b.min, b.max); }
  return [cx / (3 * a), cy / (3 * a)];
}

function ScaleBar({ zoom, h }: { zoom: number; h: number }) {
  const target = 120 / zoom;
  const step = [1, 2, 5].flatMap((k) => [0.1, 1, 10, 100, 1000].map((m) => k * m)).sort((a, b) => a - b).filter((s) => s <= target).pop() ?? 0.1;
  const w = step * zoom;
  return (
    <g className="scalebar" transform={`translate(14,${h - 52})`}>
      <path d={`M0,0V6H${w}V0`} /><text x={w / 2} y={-4} textAnchor="middle">{step >= 1 ? step : step.toFixed(1)} m</text>
    </g>
  );
}
