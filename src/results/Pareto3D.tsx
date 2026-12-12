// Rotatable 3D scatter of feasible results only: three objectives on the axes, an optional fourth as colour
// (one hue, light → dark). Pareto points are larger markers (and darker when no colour objective is set),
// other kept solutions smaller ones, every feasible evaluation is a point cloud. Shape = algorithm. Click a marker to pick it.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ALGO_SHAPE } from './colors';
import { short, type ResPoint } from './charts';

const S = 10; // cube size
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888';

function label(text: string, color: string, size = 0.55, bold = false): THREE.Sprite {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  const font = `${bold ? '600 ' : ''}44px ${css('--font')}`;
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 16; c.height = 60;
  g.font = font; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 8, 30);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set((size * c.width) / c.height, size, 1);
  sp.renderOrder = 10;
  return sp;
}

const GEOS: Record<string, THREE.BufferGeometry> = {
  circle: new THREE.SphereGeometry(0.11, 14, 10),
  square: new THREE.BoxGeometry(0.18, 0.18, 0.18),
  triangle: new THREE.ConeGeometry(0.12, 0.21, 3),
  down: new THREE.ConeGeometry(0.12, 0.21, 3).rotateX(Math.PI),
  diamond: new THREE.OctahedronGeometry(0.13),
  cross: new THREE.TorusGeometry(0.09, 0.035, 8, 14),
};
/** Pareto set, other archived solutions, all feasible evaluations. */
export const P3D_COLORS = { pareto: '#0d9488', archive: '#64748b', cloud: '#94a3b8' };
/** Sequential ramp for the 4th objective (one hue, light = low, dark = high). */
export const P3D_RAMP = ['#bae6fd', '#0c4a6e'] as const;
const rampColor = (k: number) => new THREE.Color(P3D_RAMP[0]).lerp(new THREE.Color(P3D_RAMP[1]), Math.max(0, Math.min(1, k)));

/** `labels` has a 4th entry when a 4th objective is coloured; then pts.v / cloud rows / baseline carry 4 values. */
export function Pareto3D({ pts, cloud = [], labels, sel, onPick, baseline }: { pts: ResPoint[]; cloud?: number[][]; labels: string[]; sel: string | null; onPick(p: ResPoint): void; baseline?: number[] }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ setSel(k: string | null): void } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const pick = useRef(onPick); pick.current = onPick;

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
    cam.position.set(S * 1.9, S * 1.3, S * 1.9);
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.target.set(S / 2, S / 2, S / 2); ctl.enableDamping = true;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2.2));
    const dl = new THREE.DirectionalLight(0xffffff, 1.2); dl.position.set(10, 20, 5); scene.add(dl);

    const ink = css('--muted'), text = css('--text'), gridC = css('--border-strong');
    // Ranges
    const rg = [0, 1, 2].map((j) => { let a = Infinity, b = -Infinity; for (const v of [...pts.map((p) => p.v[j]), ...cloud.map((c) => c[j]), ...(baseline ? [baseline[j]] : [])]) { if (v < a) a = v; if (v > b) b = v; } const d = (b - a || 1) * 0.06; return [a - d, b + d]; });
    const n = (j: number, v: number) => ((v - rg[j][0]) / (rg[j][1] - rg[j][0] || 1)) * S;
    // three axes: objective 0 → x, 1 → z (depth), 2 → y (up)
    const P = (v: number[]) => new THREE.Vector3(n(0, v[0]), n(2, v[2]), n(1, v[1]));
    // Back grid planes
    const gm = new THREE.LineBasicMaterial({ color: gridC, transparent: true, opacity: 0.7 });
    const lines: number[] = [];
    for (let i = 0; i <= 4; i++) {
      const k = (i * S) / 4;
      lines.push(k, 0, 0, k, 0, S, 0, 0, k, S, 0, k); // floor
      lines.push(k, 0, 0, k, S, 0, 0, k, 0, S, k, 0); // back wall (z = 0)
      lines.push(0, 0, k, 0, S, k, 0, k, 0, 0, k, S); // side wall (x = 0)
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    scene.add(new THREE.LineSegments(lg, gm));
    // Tick + axis labels
    for (let i = 0; i <= 4; i++) {
      const k = (i * S) / 4;
      const t0 = label(short(rg[0][0] + ((rg[0][1] - rg[0][0]) * i) / 4), ink, 0.42); t0.position.set(k, -0.4, S + 0.6); scene.add(t0);
      const t1 = label(short(rg[1][0] + ((rg[1][1] - rg[1][0]) * i) / 4), ink, 0.42); t1.position.set(S + 0.9, -0.4, k); scene.add(t1);
      const t2 = label(short(rg[2][0] + ((rg[2][1] - rg[2][0]) * i) / 4), ink, 0.42); t2.position.set(-0.9, k, S + 0.3); scene.add(t2);
    }
    const a0 = label(labels[0], text, 0.6, true); a0.position.set(S / 2, -1.3, S + 1.6); scene.add(a0);
    const a1 = label(labels[1], text, 0.6, true); a1.position.set(S + 2.4, -1.3, S / 2); scene.add(a1);
    const a2 = label(labels[2], text, 0.6, true); a2.position.set(-1.2, S + 0.9, S); scene.add(a2);

    // 4th objective → colour
    const c4 = labels.length >= 4;
    let r4: [number, number] = [0, 1];
    if (c4) { let a = Infinity, b = -Infinity; for (const v of [...pts.map((p) => p.v[3]), ...cloud.map((c) => c[3])]) { if (v < a) a = v; if (v > b) b = v; } r4 = [a, b > a ? b : a + 1]; }
    const k4 = (v: number) => (v - r4[0]) / (r4[1] - r4[0]);
    if (cloud.length) {
      const g = new THREE.BufferGeometry().setFromPoints(cloud.map((v) => P(v)));
      if (c4) { const col: number[] = []; for (const v of cloud) { const c = rampColor(k4(v[3])); col.push(c.r, c.g, c.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); }
      scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: c4 ? 0xffffff : P3D_COLORS.cloud, vertexColors: c4, size: 3, sizeAttenuation: false, transparent: true, opacity: c4 ? 0.7 : 0.55, depthWrite: false })));
    }
    const meshes: THREE.Mesh[] = [];
    const matPareto = new THREE.MeshStandardMaterial({ color: P3D_COLORS.pareto, roughness: 0.4, metalness: 0.05 });
    const matArchive = new THREE.MeshStandardMaterial({ color: P3D_COLORS.archive, roughness: 0.6, transparent: true, opacity: 0.7 });
    for (const p of pts) {
      const mat = c4 ? new THREE.MeshStandardMaterial({ color: rampColor(k4(p.v[3])), roughness: 0.45 }) : p.nd ? matPareto : matArchive;
      const m = new THREE.Mesh(GEOS[ALGO_SHAPE[p.algo]], mat);
      m.position.copy(P(p.v));
      m.scale.setScalar(p.nd ? 1.25 : 0.7);
      m.userData.p = p;
      scene.add(m); meshes.push(m);
    }
    if (baseline) {
      const b = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), new THREE.MeshBasicMaterial({ color: text, wireframe: true }));
      b.position.copy(P(baseline)); scene.add(b);
      const bl = label('baseline', text, 0.45); bl.position.copy(b.position).add(new THREE.Vector3(0, 0.6, 0)); scene.add(bl);
    }
    const ring = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), new THREE.MeshBasicMaterial({ color: text, wireframe: true }));
    ring.visible = false; scene.add(ring);
    api.current = { setSel: (k) => { const m = meshes.find((x) => (x.userData.p as ResPoint).key === k); ring.visible = !!m; if (m) ring.position.copy(m.position); } };

    const ray = new THREE.Raycaster();
    const hit = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
      const h = ray.intersectObjects(meshes, false)[0];
      return h ? (h.object.userData.p as ResPoint) : null;
    };
    let down: { x: number; y: number } | null = null;
    const el2 = renderer.domElement;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) { const p = hit(e); if (p) pick.current(p); } down = null; };
    const onMove = (e: PointerEvent) => {
      if (e.buttons) return;
      const p = hit(e), r = el.getBoundingClientRect();
      el2.style.cursor = p ? 'pointer' : '';
      setTip(p ? { x: e.clientX - r.left, y: e.clientY - r.top, text: p.tip } : null);
    };
    el2.addEventListener('pointerdown', onDown); el2.addEventListener('pointerup', onUp); el2.addEventListener('pointermove', onMove);
    el2.addEventListener('pointerleave', () => setTip(null));
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    let raf = 0;
    const loop = () => { raf = requestAnimationFrame(loop); ctl.update(); renderer.render(scene, cam); };
    loop();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Sprite || o instanceof THREE.Points) {
          if (!(o instanceof THREE.Mesh && Object.values(GEOS).includes(o.geometry))) o.geometry?.dispose();
          const m = o.material as THREE.Material & { map?: THREE.Texture };
          m.map?.dispose(); m.dispose();
        }
      });
      renderer.dispose(); el2.remove(); api.current = null;
    };
  }, [pts, cloud, labels, baseline]);

  useEffect(() => { api.current?.setSel(sel); }, [sel, pts]);

  return (
    <div className="p3d" ref={host}>
      {tip && <div className="p3d-tip" style={{ left: tip.x + 12, top: tip.y + 12 }}>{tip.text}</div>}
    </div>
  );
}
