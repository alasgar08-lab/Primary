import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { IfcMeshData } from '../ifc/types';

export type CameraView = 'iso' | 'top' | 'front' | 'back' | 'left' | 'right';
export interface ViewerColors { base: string; precast: string; selected: string; hover: string; background: string; grid: string; soil: string }

type State = { precast: boolean; selected: boolean; hidden: boolean };
/** Element state during the 3D simulation. */
/** future/done: precast not yet / already installed; unbuilt/built: other (cast-in-place) elements before / after their level is reached. */
export type SimState = 'future' | 'off' | 'stock' | 'live' | 'done' | 'unbuilt' | 'built';

/** Imperative three.js viewer for IFC elements with per-element highlight and picking. */
export class ModelViewer {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.1, 5000);
  private controls: OrbitControls;
  private root = new THREE.Group();
  private meshes = new Map<number, THREE.Mesh>();
  private states = new Map<number, State>();
  private mats: Record<'base' | 'precast' | 'selected' | 'hover' | 'ghost' | 'live' | 'future', THREE.MeshStandardMaterial>;
  private sim: Map<number, SimState> | null = null;
  /** Called right after each rendered frame (same task, so the canvas can be copied). */
  onAfterRender: (() => void) | null = null;
  private grid: THREE.GridHelper | null = null;
  private sun = new THREE.DirectionalLight(0xffffff, 2.2);
  private hoverId: number | null = null;
  private raycaster = new THREE.Raycaster();
  private ro: ResizeObserver;
  private frame = 0;
  private needsRender = true;
  private downAt: { x: number; y: number } | null = null;
  onPick: (id: number | null, additive: boolean) => void = () => {};
  /** Box selection finished: ids inside (left→right drag: fully inside; right→left: touching). */
  onBoxSelect: (ids: number[], additive: boolean) => void = () => {};
  /** Plain left-drag draws a selection box instead of orbiting (Shift+drag always does). */
  boxMode = false;
  private box: { x0: number; y0: number; el: HTMLDivElement } | null = null;
  onHover: (id: number | null) => void = () => {};

  constructor(private host: HTMLElement, colors: ViewerColors) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const mk = (c: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.72, metalness: 0.02, side: THREE.DoubleSide, ...extra });
    this.mats = {
      base: mk(colors.base),
      precast: mk(colors.precast, { roughness: 0.55 }),
      selected: mk(colors.selected, { emissive: new THREE.Color(colors.selected), emissiveIntensity: 0.25 }),
      hover: mk(colors.hover, { emissive: new THREE.Color(colors.hover), emissiveIntensity: 0.15 }),
      ghost: mk(colors.base, { transparent: true, opacity: 0.12, depthWrite: false }),
      live: mk(colors.selected, { emissive: new THREE.Color(colors.selected), emissiveIntensity: 0.35, roughness: 0.45 }),
      future: mk(colors.precast, { transparent: true, opacity: 0.16, depthWrite: false }),
    };

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 0.9));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun, this.sun.target, this.root);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener('change', () => (this.needsRender = true));
    this.camera.position.set(40, 30, 40);

    this.setColors(colors);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerleave', () => this.setHover(null));
    // Capture on the host runs before OrbitControls' own pointerdown on the canvas.
    host.addEventListener('pointerdown', this.onBoxDown, { capture: true });
    window.addEventListener('pointermove', this.onBoxMove);
    window.addEventListener('pointerup', this.onBoxUp);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    const loop = () => {
      this.frame = requestAnimationFrame(loop);
      if (this.controls.update() || this.needsRender) { this.renderer.render(this.scene, this.camera); this.needsRender = false; this.onAfterRender?.(); }
    };
    loop();
  }

  setColors(c: ViewerColors) {
    this.scene.background = new THREE.Color(c.background);
    this.mats.base.color.set(c.base); this.mats.ghost.color.set(c.base);
    this.mats.precast.color.set(c.precast);
    this.mats.selected.color.set(c.selected); this.mats.selected.emissive.set(c.selected);
    this.mats.hover.color.set(c.hover); this.mats.hover.emissive.set(c.hover);
    this.mats.live.color.set(c.selected); this.mats.live.emissive.set(c.selected); this.mats.future.color.set(c.precast);
    this.gridColor = c.grid;
    this.soilColor = c.soil;
    if (this.modelBox) this.buildGround(this.groundY ?? this.modelBox.min.y);
    this.needsRender = true;
  }
  private gridColor = '#ccc';
  /** Simulation look: the ground outside the site takes the sky (background) colour. */
  private skyGround = false;
  setSkyGround(on: boolean) {
    this.skyGround = on;
    if (this.modelBox) this.buildGround(this.groundY ?? this.modelBox.min.y);
    this.needsRender = true;
  }

  load(meshes: IfcMeshData[]) {
    this.clear();
    for (const m of meshes) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
      g.setIndex(new THREE.BufferAttribute(m.idx, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.mats.base);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData.id = m.expressId;
      this.meshes.set(m.expressId, mesh);
      this.states.set(m.expressId, { precast: false, selected: false, hidden: false });
      this.root.add(mesh);
    }
    const box = new THREE.Box3().setFromObject(this.root);
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    this.modelBox = box.clone();
    this.buildGround(this.groundY ?? box.min.y);
    const r = Math.max(size.length(), 10);
    this.sun.position.set(center.x + r * 0.6, center.y + r, center.z + r * 0.4);
    this.sun.target.position.copy(center);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 0.1; cam.far = r * 4; cam.updateProjectionMatrix();
    this.fit();
  }

  private modelBox: THREE.Box3 | null = null;
  private groundY: number | null = null;
  private groundGroup = new THREE.Group();
  private siteGroup = new THREE.Group();

  /** Ground level in local Z (three.js Y). Elements below it read as underground. */
  setGround(localZ: number) {
    if (this.groundY !== null && Math.abs(this.groundY - localZ) < 1e-6) return;
    this.groundY = localZ;
    if (this.modelBox) this.buildGround(localZ);
  }

  private buildGround(y: number) {
    this.scene.remove(this.groundGroup);
    this.groundGroup.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose(); });
    this.groundGroup = new THREE.Group();
    this.grid = null;
    const box = this.modelBox!;
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.z, 10) * 1.8 + this.siteSpan;
    const step = span > 300 ? 10 : span > 80 ? 5 : 1;
    const gridSize = Math.ceil(span / step) * step;
    this.grid = new THREE.GridHelper(gridSize, gridSize / step, this.gridColor, this.gridColor);
    this.grid.position.set(center.x, y + 0.005, center.z);
    const gm = this.grid.material as THREE.Material; gm.transparent = true; gm.opacity = 0.45;
    // Translucent soil: underground parts (piles, footings) stay visible through it.
    const soil = new THREE.Mesh(new THREE.PlaneGeometry(gridSize, gridSize),
      new THREE.MeshStandardMaterial({ color: this.skyGround ? (this.scene.background as THREE.Color) : this.soilColor, emissive: this.skyGround ? (this.scene.background as THREE.Color) : '#000000', transparent: true, opacity: 0.55, depthWrite: false, roughness: 1, side: THREE.DoubleSide }));
    soil.rotation.x = -Math.PI / 2; soil.position.set(center.x, y, center.z); soil.renderOrder = 1;
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(gridSize, gridSize), new THREE.ShadowMaterial({ opacity: 0.2 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(center.x, y + 0.002, center.z); shadow.receiveShadow = true; shadow.renderOrder = 2;
    this.groundGroup.add(soil, shadow, this.grid);
    this.scene.add(this.groundGroup);
    this.siteGroup.position.y = y;
    this.needsRender = true;
  }
  private soilColor = '#cfc6b8';
  private siteSpan = 0;

  /** Draw site layers on the ground: outlines/fills, extruded obstacles, crane candidates. */
  setSite(items: { points: [number, number][]; color: string; closed: boolean; fill: boolean; height?: number; line?: boolean; width?: number; opacity?: number; level?: number }[], candidates: [number, number][]) {
    this.scene.remove(this.siteGroup);
    this.siteGroup.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    this.siteGroup = new THREE.Group();
    this.siteGroup.position.y = this.groundY ?? 0;
    // local plan (x, y) → three (x, ·, −y)
    let maxR = 0;
    const c = this.modelBox?.getCenter(new THREE.Vector3()) ?? new THREE.Vector3();
    for (const it of items) {
      if (it.points.length < 1) continue;
      const pts = it.points.map(([x, y]) => { maxR = Math.max(maxR, Math.hypot(x - c.x, -y - c.z)); return new THREE.Vector3(x, 0.03, -y); });
      if (it.closed && pts.length > 2) pts.push(pts[0].clone());
      if (it.line !== false) this.siteGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: it.color })));
      // Surfaces (simulation view) sit in levels so overlapping finishes do not flicker: road over yard over zone over site.
      const lv = it.level ?? 0, y0 = 0.02 + lv * 0.012;
      const surfMat = (op: number, depth: boolean) => new THREE.MeshStandardMaterial({ color: it.color, transparent: op < 1, opacity: op, depthWrite: depth, side: THREE.DoubleSide, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -lv, polygonOffsetUnits: -lv });
      if (it.width && it.points.length >= 2) {
        const g = roadRibbon(it.points, it.width);
        const mesh = new THREE.Mesh(g, surfMat(it.opacity ?? 1, (it.opacity ?? 1) >= 1));
        mesh.position.y = y0; mesh.receiveShadow = true; mesh.renderOrder = 10 + lv;
        this.siteGroup.add(mesh);
      } else if (it.fill && it.points.length > 2) {
        const shape = new THREE.Shape(it.points.map(([x, y]) => new THREE.Vector2(x, y)));
        const h = it.height ?? 0;
        const geo = h > 0 ? new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }) : new THREE.ShapeGeometry(shape);
        const op = h > 0 ? 0.55 : it.opacity ?? 0.16;
        const mesh = new THREE.Mesh(geo, h > 0 ? new THREE.MeshStandardMaterial({ color: it.color, transparent: true, opacity: op, depthWrite: true, side: THREE.DoubleSide }) : surfMat(op, op >= 0.9));
        mesh.rotation.x = -Math.PI / 2; mesh.position.y = y0; mesh.castShadow = h > 0; mesh.receiveShadow = h === 0 && it.line === false; mesh.renderOrder = 10 + lv; // after the translucent soil (renderOrder 1)
        this.siteGroup.add(mesh);
      }
    }
    if (candidates.length) {
      const g = new THREE.BufferGeometry().setFromPoints(candidates.map(([x, y]) => new THREE.Vector3(x, 0.08, -y)));
      this.siteGroup.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#b91c1c', size: 4, sizeAttenuation: false })));
    }
    this.scene.add(this.siteGroup);
    const span = Math.max(0, maxR * 2 - (this.modelBox ? Math.max(this.modelBox.max.x - this.modelBox.min.x, this.modelBox.max.z - this.modelBox.min.z) * 1.8 : 0));
    if (Math.abs(span - this.siteSpan) > 1 && this.modelBox) { this.siteSpan = span; this.buildGround(this.groundY ?? this.modelBox.min.y); }
    this.needsRender = true;
  }

  fit(ids?: number[]) {
    const box = new THREE.Box3();
    if (ids?.length) ids.forEach((id) => { const m = this.meshes.get(id); if (m) box.expandByObject(m); });
    else box.setFromObject(this.root);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2 || 10;
    const dist = radius / Math.sin((this.camera.fov * Math.PI) / 360) * 1.05;
    const dir = new THREE.Vector3(1, 0.75, 1).normalize();
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.camera.near = Math.max(0.05, dist / 1000); this.camera.far = dist * 20; this.camera.updateProjectionMatrix();
    this.controls.target.copy(center);
    this.needsRender = true;
  }

  /** Apply precast / selection / ghost flags; `off` elements are not drawn at all (layer hidden). */
  setStates(precast: Set<number>, selected: Set<number>, showOnlyPrecast: boolean, off: Set<number> = new Set()) {
    for (const [id, s] of this.states) {
      s.precast = precast.has(id); s.selected = selected.has(id); s.hidden = (showOnlyPrecast && !s.precast) || off.has(id);
      const m = this.meshes.get(id);
      if (m) m.visible = !off.has(id);
      this.applyMaterial(id);
    }
    this.needsRender = true;
  }

  private applyMaterial(id: number) {
    const m = this.meshes.get(id), s = this.states.get(id);
    if (!m || !s) return;
    const st = this.sim?.get(id);
    if (st) {
      m.visible = st !== 'off';
      m.material = st === 'live' ? this.mats.live : st === 'future' ? this.mats.future : st === 'unbuilt' ? this.mats.ghost : st === 'built' ? this.mats.base : this.mats.precast;
      m.castShadow = st !== 'future' && st !== 'unbuilt';
      return;
    }
    m.material = s.selected ? this.mats.selected : id === this.hoverId ? this.mats.hover : s.hidden ? this.mats.ghost : s.precast ? this.mats.precast : this.mats.base;
    m.castShadow = !s.hidden;
  }

  private setHover(id: number | null) {
    if (id === this.hoverId) return;
    const prev = this.hoverId; this.hoverId = id;
    if (prev != null) this.applyMaterial(prev);
    if (id != null) this.applyMaterial(id);
    this.renderer.domElement.style.cursor = id != null ? 'pointer' : '';
    this.onHover(id);
    this.needsRender = true;
  }

  private pick(ev: PointerEvent): number | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const visible = [...this.meshes.values()].filter((m) => m.visible && !this.states.get(m.userData.id)?.hidden);
    const hit = this.raycaster.intersectObjects(visible, false)[0];
    return hit ? (hit.object.userData.id as number) : null;
  }

  private onDown = (e: PointerEvent) => { this.downAt = { x: e.clientX, y: e.clientY }; };

  // ---------- box selection ----------
  private onBoxDown = (e: PointerEvent) => {
    if (e.button !== 0 || !(this.boxMode || e.shiftKey) || e.target !== this.renderer.domElement) return;
    this.controls.enabled = false;
    const r = this.host.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'vp-box';
    this.host.appendChild(el);
    this.box = { x0: e.clientX - r.left, y0: e.clientY - r.top, el };
    this.downAt = null;
    this.onBoxMove(e);
  };
  private onBoxMove = (e: PointerEvent) => {
    if (!this.box) return;
    const r = this.host.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, { x0, y0, el } = this.box;
    Object.assign(el.style, { left: `${Math.min(x, x0)}px`, top: `${Math.min(y, y0)}px`, width: `${Math.abs(x - x0)}px`, height: `${Math.abs(y - y0)}px` });
    el.classList.toggle('crossing', x < x0);
  };
  private onBoxUp = (e: PointerEvent) => {
    if (!this.box) return;
    const r = this.host.getBoundingClientRect(), x1 = e.clientX - r.left, y1 = e.clientY - r.top, { x0, y0, el } = this.box;
    el.remove(); this.box = null; this.controls.enabled = true;
    const additive = e.ctrlKey || e.metaKey;
    if (Math.abs(x1 - x0) < 4 && Math.abs(y1 - y0) < 4) return; // a click: the canvas handler picks
    this.onBoxSelect(this.idsInBox(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), x1 < x0), additive);
  };

  /** Elements whose screen-projected bounding box is inside (window) or touches (crossing) the rectangle (host pixels). */
  idsInBox(l: number, t: number, r: number, b: number, crossing: boolean): number[] {
    const w = this.host.clientWidth, h = this.host.clientHeight, out: number[] = [];
    const v = new THREE.Vector3();
    this.camera.updateMatrixWorld();
    for (const [id, m] of this.meshes) {
      if (!m.visible || this.states.get(id)?.hidden) continue;
      const g = m.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox!;
      let sx0 = Infinity, sy0 = Infinity, sx1 = -Infinity, sy1 = -Infinity, behind = false;
      for (let k = 0; k < 8; k++) {
        v.set(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).add(m.position).project(this.camera);
        if (v.z > 1) { behind = true; break; }
        const sx = ((v.x + 1) / 2) * w, sy = ((1 - v.y) / 2) * h;
        sx0 = Math.min(sx0, sx); sx1 = Math.max(sx1, sx); sy0 = Math.min(sy0, sy); sy1 = Math.max(sy1, sy);
      }
      if (behind) continue;
      const hit = crossing ? sx1 >= l && sx0 <= r && sy1 >= t && sy0 <= b : sx0 >= l && sx1 <= r && sy0 >= t && sy1 <= b;
      if (hit) out.push(id);
    }
    return out;
  }
  private onUp = (e: PointerEvent) => {
    if (!this.downAt || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > 4;
    this.downAt = null;
    if (!moved) this.onPick(this.pick(e), e.ctrlKey || e.metaKey || e.shiftKey);
  };
  private onMove = (e: PointerEvent) => { if (e.buttons === 0) this.setHover(this.pick(e)); };

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.needsRender = true;
  }

  // ---------- simulation hooks ----------
  get canvas(): HTMLCanvasElement { return this.renderer.domElement; }
  get three() { return { scene: this.scene, camera: this.camera, controls: this.controls }; }
  add(o: THREE.Object3D) { this.scene.add(o); this.needsRender = true; }
  remove(o: THREE.Object3D) { this.scene.remove(o); this.needsRender = true; }
  requestRender() { this.needsRender = true; }
  /** Enter simulation mode: the given elements are driven by setSim / setOffset; others keep their look. */
  beginSim(ids: number[]) { this.sim = new Map(ids.map((id) => [id, 'future'])); for (const id of ids) this.applyMaterial(id); this.needsRender = true; }
  endSim() { const ids = this.sim ? [...this.sim.keys()] : []; this.sim = null; for (const id of ids) { this.meshes.get(id)?.position.set(0, 0, 0); this.applyMaterial(id); } this.needsRender = true; }
  setSim(id: number, st: SimState, offset: [number, number, number] | null) {
    const m = this.meshes.get(id);
    if (!m || !this.sim) return;
    if (this.sim.get(id) !== st) { this.sim.set(id, st); this.applyMaterial(id); }
    if (offset) m.position.set(offset[0], offset[1], offset[2]); else m.position.set(0, 0, 0);
  }
  /** Frame the model plus points from a preset direction: 3D (default), top (north up), front (from the south), back (north), left (west) or right (east); never from below. */
  fitAround(points: [number, number][], ground: number, view: CameraView = 'iso') {
    const box = new THREE.Box3().setFromObject(this.root);
    for (const [x, y] of points) box.expandByPoint(new THREE.Vector3(x, ground, -y));
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2 || 10;
    const dist = (radius / Math.sin((this.camera.fov * Math.PI) / 360)) * 0.9;
    const DIRS: Record<CameraView, [number, number, number]> = { iso: [0.9, 0.7, 1], top: [0, 1, 0.0005], front: [0, 0.12, 1], back: [0, 0.12, -1], left: [-1, 0.12, 0], right: [1, 0.12, 0] };
    const dir = new THREE.Vector3(...DIRS[view]);
    this.camera.position.copy(center).addScaledVector(dir.normalize(), dist);
    this.camera.near = Math.max(0.05, dist / 1000); this.camera.far = dist * 20; this.camera.updateProjectionMatrix();
    this.controls.target.copy(center);
    this.needsRender = true;
  }
  setShadowSpan(r: number) {
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.far = r * 4; cam.updateProjectionMatrix();
    this.needsRender = true;
  }

  clear() {
    for (const m of this.meshes.values()) m.geometry.dispose();
    this.root.clear(); this.meshes.clear(); this.states.clear(); this.hoverId = null;
    this.scene.remove(this.groundGroup); this.grid = null; this.modelBox = null;
    this.needsRender = true;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.host.removeEventListener('pointerdown', this.onBoxDown, { capture: true });
    window.removeEventListener('pointermove', this.onBoxMove);
    window.removeEventListener('pointerup', this.onBoxUp);
    this.box?.el.remove();
    this.clear();
    Object.values(this.mats).forEach((m) => m.dispose());
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** Flat strip of the given width along a plan polyline (three space, y = 0), with round joints so corners close. */
function roadRibbon(points: [number, number][], width: number): THREE.BufferGeometry {
  const half = width / 2, pos: number[] = [];
  const tri = (a: [number, number], b: [number, number], c: [number, number]) => pos.push(a[0], 0, -a[1], b[0], 0, -b[1], c[0], 0, -c[1]);
  for (let i = 0; i + 1 < points.length; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[i + 1];
    const L = Math.hypot(x2 - x1, y2 - y1);
    if (L < 1e-6) continue;
    const nx = (-(y2 - y1) / L) * half, ny = ((x2 - x1) / L) * half;
    const a: [number, number] = [x1 + nx, y1 + ny], b: [number, number] = [x1 - nx, y1 - ny], c: [number, number] = [x2 - nx, y2 - ny], d: [number, number] = [x2 + nx, y2 + ny];
    tri(a, b, c); tri(a, c, d);
  }
  for (let i = 1; i + 1 < points.length; i++) {
    const [cx, cy] = points[i], n = 16;
    for (let k = 0; k < n; k++) {
      const t0 = (k / n) * Math.PI * 2, t1 = ((k + 1) / n) * Math.PI * 2;
      tri([cx, cy], [cx + Math.cos(t0) * half, cy + Math.sin(t0) * half], [cx + Math.cos(t1) * half, cy + Math.sin(t1) * half]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
