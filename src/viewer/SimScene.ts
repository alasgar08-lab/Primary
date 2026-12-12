// 3D playback of a simulated plan (Phase 6): procedural tower cranes (mast, slewing jib, trolley,
// rope, hook block, slings), trailers driving gate → bay, and IFC elements moved along the hook path.
// Display only: motion follows the simulator's phases (opPose); objectives are not re-evaluated.
import * as THREE from 'three';
import { counterJibOf, craneApex, type Problem, type CraneInst, type Lift } from '../engine/model';
import type { Plan } from '../engine/plan';
import { opPose, type Op, type SimResult, type TripResult } from '../engine/simulate';
import type { ModelViewer, SimState } from './ModelViewer';
import { motion, parkHeading, pathLength, pointAlong, slicePath, truckPoseAt } from '../engine/roads';
import { buildCrane, buildTruck } from './rigModels';

export const CRANE_COLORS = ['#e0a100', '#dc2626', '#2563eb', '#16a34a', '#7c3aed', '#0891b2'];
const TRUCK_COLORS = ['#334155', '#0f766e', '#7c2d12', '#1e3a8a', '#4d7c0f', '#831843'];

/** plan (x, y) + local z → three (x, z, −y). */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);

function textSprite(text: string, color: string, bg: string, h = 1.6): THREE.Sprite {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  g.font = '600 40px system-ui, sans-serif';
  const w = Math.ceil(g.measureText(text).width) + 28;
  c.width = w; c.height = 60;
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, 60, 14); g.fill();
  g.font = '600 40px system-ui, sans-serif'; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 14, 31);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set((h * w) / 60, h, 1); s.renderOrder = 20;
  return s;
}

interface CraneRig {
  c: CraneInst; slew: THREE.Group; trolley: THREE.Group; rope: THREE.Line; hook: THREE.Group; slings: THREE.LineSegments; ring: THREE.Mesh;
  ops: Op[]; label: THREE.Sprite;
}
interface TruckRig { g: THREE.Group; tractor: THREE.Group; wheels: THREE.Object3D[]; cargo: THREE.Object3D; trips: TripResult[] }

export class SimScene {
  readonly group = new THREE.Group();
  private cranes: CraneRig[] = [];
  private trucks: TruckRig[] = [];
  /** Kingpin: where the tractor pivots, metres ahead of the trailer's middle (from the truck length). */
  private kingpin = 5;
  /** Queue spacing (m, front to front) and on-site speed (m/min), as the simulator used them. */
  private pitch = 33.5;
  private speed = 166;
  private liftOps = new Map<number, { install?: Op; unload?: Op }>();
  private tripOf = new Map<number, TripResult>();
  private showRings = true;
  /** Height (m) each element sits above the trailer bed while it waits on the truck (pieces picked later lie lower). */
  private stackDz = new Map<number, number>();
  /** Other (non-precast) elements: built once every precast element of a lower level is installed. */
  private others: { id: number; builtAt: number }[] = [];
  futureMode: 'ghost' | 'hidden' = 'hidden';

  constructor(private viewer: ModelViewer, private p: Problem, private plan: Plan, res: SimResult, others: { id: number; bottomZ: number }[] = [], coordText?: (p: [number, number]) => string) {
    const g0 = p.groundZ;
    // ----- cranes -----
    plan.cranes.forEach((c, ci) => {
      const col = CRANE_COLORS[ci % CRANE_COLORS.length];
      const H = Math.max(5, c.jibZ - g0), w = Math.max(1.6, Math.min(2.5, c.type.baseSize * 0.3 || 2));
      const L = c.type.jib;
      const { base, slew, trolley, hook } = buildCrane({ color: col, H, jib: L, counterJib: counterJibOf(c.type), apexH: craneApex(c.type), baseSize: c.type.baseSize, mastW: w });
      base.position.copy(V(c.pos[0], c.pos[1], g0));
      const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]), new THREE.LineBasicMaterial({ color: '#18181b' }));
      rope.frustumCulled = false; this.group.add(rope);
      this.group.add(hook);
      const slings = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#f97316' }));
      slings.geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Array(24).fill(0), 3));
      slings.frustumCulled = false; this.group.add(slings);
      // Jib reach ring: drawn after the ground surfaces (renderOrder 10–13) and a little above them, so roads,
      // zones and the yard never cover it.
      const ring = new THREE.Mesh(new THREE.RingGeometry(L - 0.11, L + 0.11, 256), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).lerp(new THREE.Color('#ffffff'), 0.15), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }));
      ring.rotation.x = -Math.PI / 2; ring.position.copy(V(c.pos[0], c.pos[1], g0 + 0.15)); ring.renderOrder = 30; this.group.add(ring);
      const label = textSprite(c.name, '#ffffff', col, 2.2); label.position.set(0, H + Math.max(8, L * 0.14) + 4.8, 0); base.add(label);
      if (coordText) { const xy = textSprite(coordText(c.pos), '#ffffff', 'rgba(24,24,27,0.82)', 1.9); xy.position.set(0, H + Math.max(8, L * 0.14) + 2.2, 0); label.userData.xy = xy; base.add(xy); }
      this.group.add(base);
      this.cranes.push({ c, slew, trolley, rope, hook, slings, ring, label, ops: res.ops.filter((o) => o.crane === ci).sort((a, b) => a.start - b.start) });
    });

    // ----- elements -----
    for (const o of res.ops) {
      if (o.kind === 'park') continue;
      const e = this.liftOps.get(o.liftId) ?? {};
      e[o.kind] = o;
      this.liftOps.set(o.liftId, e);
    }
    const tripById = new Map(res.trips.map((t) => [t.id, t]));
    for (const [id, e] of this.liftOps) { const tr = tripById.get((e.unload ?? e.install)!.tripId); if (tr) this.tripOf.set(id, tr); }
    // Stack order on the trailer: the piece lifted first lies on top.
    const attachAt = (id: number) => { const e = this.liftOps.get(id); const o = e?.unload ?? e?.install; return o ? o.start + o.empty : Infinity; };
    for (const tr of res.trips) {
      const ids = tr.liftIds.slice().sort((a, b) => attachAt(b) - attachAt(a));
      let z = 0;
      for (const id of ids) { this.stackDz.set(id, z); z += p.byId.get(id)?.height ?? 0; }
    }
    // A cast-in-place element is shown built when all precast elements below its base are installed.
    const done = p.lifts.map((l) => ({ z: l.bottomZ, end: this.liftOps.get(l.id)?.install?.end ?? Infinity })).sort((a, b) => a.z - b.z);
    this.others = others.map((o) => { let t = 0; for (const d of done) { if (d.z >= o.bottomZ - 0.3) break; t = Math.max(t, d.end); } return { id: o.id, builtAt: t }; });
    viewer.beginSim([...p.lifts.map((l) => l.id), ...this.others.map((o) => o.id)]);

    // ----- trucks, bays, gate -----
    this.pitch = (p.log.truckLengthM ?? 16.5) + Math.max(p.log.queueGapM ?? 17, 3);
    this.speed = (Math.max(0.5, p.log.speedOnSiteKmh) * 1000) / 60;
    const nTrucks = Math.max(0, ...res.trips.map((t) => t.truck + 1));
    for (let k = 0; k < nTrucks; k++) {
      const col = TRUCK_COLORS[k % TRUCK_COLORS.length];
      // Semi-trailer (origin = middle of the bed) and a tractor that pivots at the kingpin, so it bends through turns.
      const { g, tractor, wheels, cargo, kingpin } = buildTruck(col, p.log.truckLengthM ?? 16.5);
      this.kingpin = kingpin;
      const tag = textSprite(`🚚${k + 1}`, '#fff', col, 1.4); tag.position.set(4.45, 5.4, 0); tractor.add(tag);
      g.visible = false;
      this.group.add(g);
      this.trucks.push({ g, tractor, wheels, cargo, trips: res.trips.filter((t) => t.truck === k) });
    }
    for (const b of p.bays) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.4), new THREE.MeshBasicMaterial({ color: '#2563eb', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.rotation.z = (b.headingDeg * Math.PI) / 180; m.position.copy(V(b.pos[0], b.pos[1], g0 + 0.05));
      this.group.add(m);
      const s = textSprite(b.name, '#fff', '#2563eb', 1.2); s.position.copy(V(b.pos[0], b.pos[1], g0 + 1)); this.group.add(s);
    }
    for (const g of p.gates ?? []) {
      const tag = g.canIn && g.canOut ? '' : g.canIn ? ' IN' : ' OUT';
      const s = textSprite(`${g.name}${tag}`, '#fff', '#16a34a', 1.4); s.position.copy(V(g.pos[0], g.pos[1], g0 + 3)); this.group.add(s);
    }
    viewer.add(this.group);
  }

  setRings(on: boolean) { this.showRings = on; for (const c of this.cranes) c.ring.visible = on; this.viewer.requestRender(); }
  setLabels(on: boolean) { for (const c of this.cranes) { c.label.visible = on; if (c.label.userData.xy) (c.label.userData.xy as THREE.Sprite).visible = on; } this.viewer.requestRender(); }

  /** Pose everything at model time t (working minutes). */
  update(t: number) {
    const g0 = this.p.groundZ;
    // cranes
    for (const cr of this.cranes) {
      const { c } = cr;
      let op: Op | null = null;
      for (const o of cr.ops) { if (o.start <= t) op = o; else break; }
      const first = cr.ops[0];
      const pose = op ? opPose(this.plan.cranes, op, t) : first ? opPose(this.plan.cranes, first, first.start) : { a: 0, r: c.type.jib * 0.3, hookZ: c.jibZ - 3, bottomZ: 0, hangR: 0 };
      cr.slew.rotation.y = pose.a;
      cr.trolley.position.x = pose.r;
      const hx = c.pos[0] + Math.cos(pose.a) * pose.r, hy = c.pos[1] + Math.sin(pose.a) * pose.r;
      const top = V(hx, hy, c.jibZ - 0.6), hook = V(hx, hy, pose.hookZ + 0.5);
      const rp = cr.rope.geometry.getAttribute('position') as THREE.BufferAttribute;
      rp.setXYZ(0, top.x, top.y, top.z); rp.setXYZ(1, hook.x, hook.y, hook.z); rp.needsUpdate = true;
      cr.hook.position.copy(V(hx, hy, pose.hookZ));
      cr.hook.rotation.y = pose.a;
      // slings while an element hangs
      const loaded = op && t >= op.start + op.empty && t < op.end ? op : null;
      const pos = cr.slings.geometry.getAttribute('position') as THREE.BufferAttribute;
      if (loaded) {
        const l = this.p.byId.get(loaded.liftId)!;
        const zTop = pose.hookZ - loaded.sling;
        const hx2 = (l.max[0] - l.min[0]) / 2 * 0.8, hy2 = (l.max[1] - l.min[1]) / 2 * 0.8;
        const corners: [number, number][] = [[-hx2, -hy2], [hx2, -hy2], [hx2, hy2], [-hx2, hy2]];
        corners.forEach(([dx, dy], i) => { const a = V(hx, hy, pose.hookZ - 0.85), b = V(hx + dx, hy + dy, zTop); pos.setXYZ(i * 2, a.x, a.y, a.z); pos.setXYZ(i * 2 + 1, b.x, b.y, b.z); });
        cr.slings.visible = true;
      } else cr.slings.visible = false;
      pos.needsUpdate = true;
      cr.ring.visible = this.showRings;
    }
    // elements
    for (const l of this.p.lifts) {
      const e = this.liftOps.get(l.id);
      if (!e?.install) { this.viewer.setSim(l.id, this.futureMode === 'ghost' ? 'future' : 'off', null); continue; }
      const I = e.install, U = e.unload;
      const attach = (o: Op) => o.start + o.empty;
      let st: SimState, off: [number, number, number] | null = null;
      if (t >= I.end) st = 'done';
      else if (t >= attach(I)) { st = 'live'; off = this.offset(l, I, t); }
      else if (U && t >= U.end) { st = 'stock'; off = this.offset(l, U, U.end); }
      else if (U && t >= attach(U)) { st = 'live'; off = this.offset(l, U, t); }
      else {
        const tr = this.tripOf.get(l.id), first = U ?? I;
        if (tr && t >= tr.atBay && t < tr.gateOut) { st = 'stock'; off = this.offset(l, first, attach(first)); off[1] += this.stackDz.get(l.id) ?? 0; }
        else st = this.futureMode === 'ghost' ? 'future' : 'off';
      }
      this.viewer.setSim(l.id, st, off);
    }
    for (const o of this.others) this.viewer.setSim(o.id, t >= o.builtAt ? 'built' : this.futureMode === 'ghost' ? 'unbuilt' : 'off', null);
    // trucks (a truck held at the gate waits on the road outside it, in a queue in arrival order)
    const waiting = (x: TripResult) => x.gateIn - x.wantGate > 0.5 && x.wantGate <= t && t < x.gateIn && x.inPath.length > 1;
    const queue = this.trucks.flatMap((tk) => tk.trips.filter(waiting)).sort((a, b) => a.gateIn - b.gateIn);
    for (const tk of this.trucks) {
      const tr = tk.trips.find((x) => x.gateIn <= t && t < x.gateOut);
      const w = tr ? undefined : tk.trips.find(waiting);
      tk.g.visible = !!tr || !!w;
      if (w) {
        const [a, b] = w.inPath, len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
        const rank = queue.filter((x) => x.gateInIdx === w.gateInIdx).indexOf(w), back = 11 + rank * this.pitch;
        tk.g.position.copy(V(a[0] - ux * back, a[1] - uy * back, g0));
        tk.g.rotation.y = Math.atan2(uy, ux); tk.tractor.rotation.y = 0;
        tk.cargo.visible = true;
        continue;
      }
      if (!tr) continue;
      const bay = this.p.bays[tr.bay];
      if (!bay) { tk.g.visible = false; continue; }
      // Same motion the simulator checked for spacing: in along the entry path, parked at the bay, out along the exit path.
      const arrive = tr.gateIn + tr.driveInMin;
      // Driving: gentle start and stop, tractor bending through turns. Parked: along the bay axis, facing the
      // way it came in (the drawn heading may point either way).
      let q: { p: [number, number]; s: number; trailer: number; tractor: number };
      const qd = tr.queue;
      if (qd && t < qd.t1 + (tr.driveInMin - (qd.t0 - tr.gateIn))) {
        // Queued on the site road: drive to its slot, move up as trucks ahead go in, then on to the bay.
        const total = pathLength(tr.inPath), toSlot = qd.t0 - tr.gateIn, last = tr.driveInMin - toSlot;
        if (t < qd.t0) q = truckPoseAt(motion(slicePath(tr.inPath, 0, qd.s), tr.gateIn, toSlot), t, this.kingpin);
        else if (qd.hold != null) {
          // In a holding area: parked in its spot, then on along the roads to the bay.
          const sp = this.p.holds?.[qd.hold]?.spots[qd.slot % Math.max(1, this.p.holds[qd.hold].spots.length)];
          if (t < qd.t1) { const a = sp?.a ?? 0, pa = sp?.p ?? pointAlong(tr.inPath, qd.s).p; q = { p: pa, s: 0, trailer: a, tractor: a }; }
          else q = truckPoseAt(motion(slicePath(tr.inPath, qd.s, total), qd.t1, last), t, this.kingpin);
        } else if (t < qd.t1) { const pa = pointAlong(tr.inPath, this.queuePos(tr, t)); q = { p: pa.p, s: 0, trailer: pa.a, tractor: pa.a }; }
        else q = truckPoseAt(motion(slicePath(tr.inPath, total - Math.min(total, this.pitch), total), qd.t1, last), t, this.kingpin);
      } else if (!qd && t < arrive) q = truckPoseAt(motion(tr.inPath, tr.gateIn, tr.driveInMin), t, this.kingpin);
      else if (t < tr.departBay) { const a = parkHeading(bay.headingDeg, tr.inPath); q = { p: bay.pos, s: 0, trailer: a, tractor: a }; }
      else q = truckPoseAt(motion(tr.outPath, tr.departBay, tr.driveOutMin), t, this.kingpin);
      tk.g.position.copy(V(q.p[0], q.p[1], g0));
      tk.g.rotation.y = q.trailer;
      tk.tractor.rotation.y = Math.atan2(Math.sin(q.tractor - q.trailer), Math.cos(q.tractor - q.trailer));
      for (const w of tk.wheels) w.rotation.z = -q.s / 0.5;
      tk.cargo.visible = t < tr.atBay;
    }
    this.viewer.requestRender();
  }

  /** Where a queued truck stands at t (arc length along its way in): one slot further up for every truck ahead
   *  that has gone on to the bay, gliding up over the time it takes to drive one slot. */
  private queuePos(tr: TripResult, t: number): number {
    const qd = tr.queue!, total = pathLength(tr.inPath), mv = this.pitch / this.speed;
    let idx = 1;
    for (const tk of this.trucks) for (const o of tk.trips) {
      const oq = o.queue;
      if (!oq || oq.hold != null || o === tr || o.bay !== tr.bay || o.gateInIdx !== tr.gateInIdx || oq.t0 > qd.t0 || (oq.t0 === qd.t0 && o.id >= tr.id)) continue;
      idx += t < oq.t1 ? 1 : Math.max(0, 1 - (t - oq.t1) / mv);
    }
    return Math.max(qd.s, total - idx * this.pitch);
  }

  /** Translation (three space) that moves element l from its installed place to hang below the hook of op o at time t. */
  private offset(l: Lift, o: Op, t: number): [number, number, number] {
    // From the attach moment on, the element hangs below the loaded hook (not the empty hook block).
    const c = this.plan.cranes[o.crane], q = opPose(this.plan.cranes, o, Math.max(t, o.start + o.empty + 1e-6));
    const hx = c.pos[0] + Math.cos(q.a) * q.r, hy = c.pos[1] + Math.sin(q.a) * q.r;
    const dx = hx - l.center[0], dy = hy - l.center[1], dz = q.bottomZ - l.bottomZ;
    return [dx, dz, -dy];
  }

  /** Plan points worth keeping in view (cranes with jib reach, bays, gate). */
  extent(): [number, number][] {
    const pts: [number, number][] = [];
    for (const { c } of this.cranes) pts.push([c.pos[0] - c.type.jib * 0.6, c.pos[1] - c.type.jib * 0.6], [c.pos[0] + c.type.jib * 0.6, c.pos[1] + c.type.jib * 0.6]);
    for (const b of this.p.bays) pts.push(b.pos);
    for (const g of this.p.gates ?? []) pts.push(g.pos);
    return pts;
  }

  dispose() {
    this.viewer.remove(this.group);
    this.viewer.endSim();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Sprite) {
        o.geometry?.dispose();
        const m = o.material as THREE.Material & { map?: THREE.Texture };
        m.map?.dispose(); m.dispose();
      }
    });
  }
}
