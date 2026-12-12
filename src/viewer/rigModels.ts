// Procedural models for the 3D simulation: a tower crane built from real struts (square mast, triangular jib,
// counter-jib with ballast, cab, tower head and pendants, trolley, hook block) and a cab-over tractor with a
// tri-axle flatbed semi-trailer. Shapes only; poses are set by SimScene.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type P3 = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);

/** Square-section strut from a to b, merged later into one mesh per frame. */
function strut(a: P3, b: P3, r: number): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const d = vb.clone().sub(va), len = d.length() || 1e-3;
  const g = new THREE.BoxGeometry(r, len, r);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}
function frame(parts: THREE.BufferGeometry[], mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(mergeGeometries(parts), mat);
  for (const p of parts) p.dispose();
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function box(parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m);
  return m;
}
function cyl(parent: THREE.Object3D, r: number, h: number, mat: THREE.Material, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', seg = 20) {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m);
  return m;
}

/** Square lattice along +Y: 4 chords, horizontal ties and alternating diagonals on every face. */
function squareLattice(w: number, h: number, step: number, chord: number, brace: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [], c: [number, number][] = [[-w / 2, -w / 2], [w / 2, -w / 2], [w / 2, w / 2], [-w / 2, w / 2]];
  for (const [x, z] of c) out.push(strut([x, 0, z], [x, h, z], chord));
  const n = Math.max(1, Math.round(h / step)), s = h / n;
  for (let k = 0; k <= n; k++) for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4], y = k * s;
    out.push(strut([a[0], y, a[1]], [b[0], y, b[1]], brace));
    if (k < n) out.push(k % 2 ? strut([a[0], y, a[1]], [b[0], y + s, b[1]], brace) : strut([b[0], y, b[1]], [a[0], y + s, a[1]], brace));
  }
  return out;
}

export interface CraneModel { base: THREE.Group; slew: THREE.Group; trolley: THREE.Group; hook: THREE.Group }

/**
 * Tower crane in its own frame: base at y = 0 (ground), slewing group at y = H with the jib's bottom chords at
 * the slew origin and the jib along +x. apexH = 0 builds a flat-top crane.
 */
export function buildCrane(o: { color: string; H: number; jib: number; counterJib: number; apexH: number; baseSize: number; mastW: number }): CraneModel {
  const { H, jib: L, counterJib: back, apexH } = o, w = o.mastW;
  const paint = new THREE.MeshStandardMaterial({ color: o.color, roughness: 0.55, metalness: 0.25 });
  const steel = new THREE.MeshStandardMaterial({ color: '#3f3f46', roughness: 0.6, metalness: 0.4 });
  const concrete = new THREE.MeshStandardMaterial({ color: '#a8a29e', roughness: 0.95 });
  const ballastMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.9 });
  const white = new THREE.MeshStandardMaterial({ color: '#f4f4f5', roughness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.08, metalness: 0.7 });
  const grate = new THREE.MeshStandardMaterial({ color: '#52525b', roughness: 0.8, metalness: 0.3 });

  const base = new THREE.Group();
  // Foundation block with the mast's anchor angles.
  const B = o.baseSize || 6;
  box(base, B, 0.5, B, concrete, 0, 0.25, 0, false);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(base, 0.5, 0.5, 0.5, steel, (sx * w) / 2, 0.75, (sz * w) / 2);
  // Mast up to the slewing unit.
  const mastTop = H - 2.2;
  const mast = frame(squareLattice(w, mastTop - 0.5, w, 0.2, 0.09), paint); mast.position.y = 0.5; base.add(mast);
  // Ladder rails inside the mast (a detail that reads as "real" from close up).
  box(base, 0.05, mastTop - 0.5, 0.05, steel, -w / 2 + 0.35, 0.5 + (mastTop - 0.5) / 2, 0.25, false);
  box(base, 0.05, mastTop - 0.5, 0.05, steel, -w / 2 + 0.35, 0.5 + (mastTop - 0.5) / 2, -0.25, false);

  const slew = new THREE.Group(); slew.position.y = H; base.add(slew);
  // Slewing ring, slewing platform and the cab beside it.
  cyl(slew, w * 0.62, 0.5, steel, 0, -1.95, 0, 'y', 32);
  box(slew, w + 0.8, 0.6, w + 0.8, paint, 0, -1.4, 0);
  const cab = new THREE.Group(); cab.position.set(1.0, -1.1, w / 2 + 1.0); slew.add(cab);
  box(cab, 2.2, 2.2, 1.6, white, 0, 0, 0);
  box(cab, 0.06, 1.2, 1.4, glass, 1.11, 0.35, 0, false);   // front window
  box(cab, 1.6, 1.1, 0.06, glass, 0.2, 0.4, 0.81, false);  // side window
  box(cab, 0.5, 0.9, 0.06, glass, -0.6, 0.4, -0.81, false);
  // Transition piece between platform and jib.
  const pivot = frame(squareLattice(w * 0.9, 1.0, 1.0, 0.18, 0.08), paint); pivot.position.y = -1.1; slew.add(pivot);

  // Jib: triangular section, bottom chords at z = ±hw (the trolley runs on them), top chord above the middle.
  const hw = 0.8, th = 1.6, step = 2.5, n = Math.max(2, Math.round(L / step)), s = L / n;
  const jp: THREE.BufferGeometry[] = [strut([0, 0, -hw], [L, 0, -hw], 0.18), strut([0, 0, hw], [L, 0, hw], 0.18), strut([0, th, 0], [L - s, th, 0], 0.16)];
  for (let k = 0; k <= n; k++) {
    const x = k * s, x2 = Math.min(L, x + s), topX = Math.min(x, L - s);
    jp.push(strut([x, 0, -hw], [x, 0, hw], 0.08));
    if (k < n) {
      const tx = Math.min(x2, L - s);
      jp.push(strut([x, 0, -hw], [tx, th, 0], 0.08), strut([x, 0, hw], [tx, th, 0], 0.08));
      if (k % 2) jp.push(strut([x, 0, -hw], [x2, 0, hw], 0.06));
    }
    void topX;
  }
  jp.push(strut([L - s, th, 0], [L, 0, -hw], 0.1), strut([L - s, th, 0], [L, 0, hw], 0.1)); // nose
  slew.add(frame(jp, paint));

  // Counter-jib: two box girders, cross members, walkway grating, hoist winch and stacked ballast slabs.
  const cz = 1.0;
  const cp: THREE.BufferGeometry[] = [strut([0, 0.25, -cz], [-back, 0.25, -cz], 0.35), strut([0, 0.25, cz], [-back, 0.25, cz], 0.35)];
  for (let x = 0; x >= -back; x -= 2) cp.push(strut([x, 0.25, -cz], [x, 0.25, cz], 0.12));
  for (const z of [-cz - 0.6, cz + 0.6]) cp.push(strut([0, 1.1, z], [-back, 1.1, z], 0.05)); // hand rails
  for (let x = 0; x >= -back; x -= 2.5) for (const z of [-cz - 0.6, cz + 0.6]) cp.push(strut([x, 0.25, z], [x, 1.1, z], 0.05));
  slew.add(frame(cp, paint));
  box(slew, back, 0.06, 2 * cz + 1.2, grate, -back / 2, 0.45, 0, false);
  const winch = new THREE.Group(); winch.position.set(-back * 0.45, 0.5, 0); slew.add(winch);
  box(winch, 1.6, 1.1, 1.6, paint, 0, 0.55, 0);
  cyl(winch, 0.45, 1.7, steel, -1.1, 0.55, 0, 'z');
  box(winch, 0.9, 0.8, 0.9, white, 0.9, 0.4, 0); // electrics cabinet
  const slabs = 4, slabT = 0.55;
  for (let i = 0; i < slabs; i++) box(slew, slabT - 0.04, 3.2, 2 * cz + 0.4, ballastMat, -back + 0.35 + i * slabT, -1.0, 0);

  // Tower head (hammerhead) with pendant bars to the jib and the counter-jib.
  if (apexH > 0) {
    const a = 0.9, top: P3 = [0, th + apexH, 0];
    const ap: THREE.BufferGeometry[] = [];
    const feet: P3[] = [[-a, th, -a], [a, th, -a], [a, th, a], [-a, th, a]];
    for (const f of feet) ap.push(strut(f, top, 0.18));
    for (let i = 0; i < 4; i++) ap.push(strut(feet[i], feet[(i + 1) % 4], 0.1));
    for (const f of feet) ap.push(strut([f[0], 0, f[2]], f, 0.14));
    const mid = 0.5, ring: P3[] = feet.map((f) => [f[0] * (1 - mid), th + apexH * mid, f[2] * (1 - mid)]);
    for (let i = 0; i < 4; i++) ap.push(strut(ring[i], ring[(i + 1) % 4], 0.07), strut(feet[i], ring[(i + 1) % 4], 0.06));
    slew.add(frame(ap, paint));
    const pend: THREE.BufferGeometry[] = [
      strut(top, [L * 0.62, th, 0], 0.07), strut(top, [L * 0.32, th, 0], 0.07),
      strut(top, [-back, 0.5, -cz], 0.07), strut(top, [-back, 0.5, cz], 0.07),
    ];
    slew.add(frame(pend, steel));
    // Aviation light on the top.
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.8 }));
    lamp.position.set(0, th + apexH + 0.25, 0); slew.add(lamp);
  } else {
    // Flat-top: a short cat-walk rail along the top chord instead of a tower head.
    slew.add(frame([strut([-back, 1.1, 0], [0, th + 0.2, 0], 0.08)], paint));
  }

  // Trolley riding under the bottom chords.
  const trolley = new THREE.Group(); trolley.position.y = -0.25; slew.add(trolley);
  box(trolley, 1.8, 0.35, 2 * hw + 0.4, steel, 0, 0, 0);
  for (const x of [-0.6, 0.6]) for (const z of [-hw, hw]) cyl(trolley, 0.16, 0.1, steel, x, 0.28, z, 'z', 12);
  for (const x of [-0.35, 0.35]) cyl(trolley, 0.22, 0.25, paint, x, -0.2, 0, 'z', 16); // sheaves

  // Hook block: yellow sheave block with warning stripes, and a forged hook below (origin = hook point).
  const hook = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.45, metalness: 0.3 });
  const black = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.6 });
  box(hook, 0.9, 0.75, 0.45, yellow, 0, 0.12, 0);
  for (const y of [-0.05, 0.3]) box(hook, 0.92, 0.08, 0.47, black, 0, y, 0, false);
  cyl(hook, 0.28, 0.5, black, 0, 0.32, 0, 'z', 16);
  cyl(hook, 0.07, 0.3, steel, 0, -0.38, 0);
  const hk = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.065, 8, 20, Math.PI * 1.5), steel);
  hk.position.set(0, -0.72, 0); hk.rotation.z = Math.PI * 0.75; hk.castShadow = true; hook.add(hk);

  return { base, slew, trolley, hook };
}

export interface TruckModel { g: THREE.Group; tractor: THREE.Group; wheels: THREE.Object3D[]; cargo: THREE.Group; kingpin: number }

/**
 * Cab-over tractor + tri-axle flatbed semi-trailer for a truck `lengthM` long overall. Trailer origin = middle of
 * its deck (deck top at 1.5 m, +x forward); the tractor group sits at the kingpin, 1 m behind the deck front, and
 * turns about it. The deck is the overall length less ~4.7 m of tractor ahead of it (as truckBody in the engine).
 */
export function buildTruck(color: string, lengthM = 16.5): TruckModel {
  const D = Math.max(6, lengthM - 4.7), k = D / 12, kingpin = D / 2 - 1;
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.35 });
  const chassis = new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.7, metalness: 0.3 });
  const deckMat = new THREE.MeshStandardMaterial({ color: '#6b5b4b', roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: '#71717a', roughness: 0.5, metalness: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d4d4d8', roughness: 0.2, metalness: 0.9 });
  const glass = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.05, metalness: 0.8 });
  const tire = new THREE.MeshStandardMaterial({ color: '#111113', roughness: 0.9 });
  const rim = new THREE.MeshStandardMaterial({ color: '#a1a1aa', roughness: 0.35, metalness: 0.7 });
  const red = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#7f1d1d', roughness: 0.4 });
  const amber = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#78350f', roughness: 0.4 });
  const lamp = new THREE.MeshStandardMaterial({ color: '#fefce8', emissive: '#fef9c3', emissiveIntensity: 0.6 });

  const wheels: THREE.Object3D[] = [];
  const tireG = new THREE.CylinderGeometry(0.5, 0.5, 0.3, 22).rotateX(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(0.3, 0.3, 0.32, 14).rotateX(Math.PI / 2);
  const wheel = (parent: THREE.Object3D, x: number, z: number) => {
    const w = new THREE.Group(); w.position.set(x, 0.5, z);
    const t = new THREE.Mesh(tireG, tire); t.castShadow = true; w.add(t);
    w.add(new THREE.Mesh(rimG, rim));
    box(w, 0.5, 0.1, 0.34, chassis, 0, 0, 0, false); // spoke bar: shows the wheel turning
    parent.add(w); wheels.push(w);
  };
  const dual = (parent: THREE.Object3D, x: number) => { for (const z of [-1.08, -0.76, 0.76, 1.08]) wheel(parent, x, z); };

  // ----- trailer (deck parts drawn for a 12 m deck and stretched to D; wheels and legs placed, not stretched) -----
  const g = new THREE.Group();
  const deck = new THREE.Group(); deck.scale.x = k; g.add(deck);
  for (const z of [-0.5, 0.5]) box(deck, 12, 0.45, 0.18, chassis, 0, 1.05, z);              // main I-beams
  for (let x = -5.5; x <= 5.5; x += 1.1) box(deck, 0.12, 0.2, 2.4, chassis, x, 1.3, 0, false); // cross members
  box(deck, 12, 0.12, 2.5, deckMat, 0, 1.44, 0);                                             // timber deck, top at 1.5
  for (const z of [-1.22, 1.22]) box(deck, 12, 0.22, 0.08, paint, 0, 1.36, z);                // side rails
  for (let x = -5.2; x <= 5.2; x += 1.3) for (const z of [-1.27, 1.27]) box(deck, 0.08, 0.12, 0.06, steel, x, 1.42, z, false); // stake pockets
  const rear = -D / 2;
  for (const x of [rear + 3.3, rear + 2.0, rear + 0.7]) dual(g, x);                         // tri-axle bogie at the rear
  for (const z of [-1, 1]) box(g, 3.2, 0.06, 0.45, chassis, rear + 2.0, 1.07, z * 0.92, false); // mudguards
  for (const z of [-0.6, 0.6]) { box(g, 0.14, 0.85, 0.14, steel, kingpin - 1.7, 0.62, z); box(g, 0.3, 0.06, 0.3, steel, kingpin - 1.7, 0.2, z, false); } // landing legs
  box(g, 0.12, 0.18, 2.2, chassis, rear - 0.05, 0.7, 0);                                    // under-run bar
  for (const z of [-0.95, 0.95]) { box(g, 0.06, 0.16, 0.3, red, rear - 0.1, 1.12, z, false); box(g, 0.06, 0.12, 0.12, amber, rear - 0.1, 1.12, z * 0.72, false); }
  // Load placeholder before the elements appear on the deck: two panels on timber dunnage.
  const cargo = new THREE.Group(); g.add(cargo);
  const panel = new THREE.MeshStandardMaterial({ color: '#b8b2a7', roughness: 0.85 });
  for (const x of [-3.5, 0, 3.5]) box(cargo, 0.15, 0.12, 2.3, new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.9 }), x, 1.56, 0, false);
  box(cargo, 9, 0.35, 2.2, panel, -0.4, 1.8, 0);
  box(cargo, 9, 0.35, 2.2, panel, -0.4, 2.2, 0);
  cargo.scale.x = k;
  for (const x of [-3, 2]) box(cargo, 0.06, 0.9, 2.32, new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.6 }), x, 1.95, 0, false); // straps

  // ----- tractor (origin at the kingpin) -----
  const tractor = new THREE.Group(); tractor.position.set(kingpin, 0, 0);
  for (const z of [-0.45, 0.45]) box(tractor, 6.0, 0.3, 0.14, chassis, 1.6, 0.95, z);
  cyl(tractor, 0.75, 0.14, chassis, 0, 1.2, 0, 'y', 24);                                   // fifth wheel
  dual(tractor, -0.7); dual(tractor, 0.65);                                               // tandem drive axles
  for (const z of [-1.08, 1.08]) wheel(tractor, 3.9, z);                                  // steer axle
  for (const z of [-1, 1]) box(tractor, 2.6, 0.06, 0.4, chassis, 0, 1.12, z * 0.92, false); // rear mudguards
  for (const z of [-1, 1]) cyl(tractor, 0.32, 1.2, chrome, 2.3, 0.75, z * 0.95, 'x', 18); // fuel / AdBlue tanks
  // Cab-over cab: body, roof deflector, glass, grille, lights, bumper, mirrors, steps.
  const cab = new THREE.Group(); cab.position.set(4.45, 0, 0); tractor.add(cab);
  box(cab, 2.2, 2.6, 2.5, paint, 0, 2.55, 0);
  const defl = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 2.4), paint); defl.position.set(-0.2, 4.15, 0); defl.rotation.z = 0.18; defl.castShadow = true; cab.add(defl);
  box(cab, 0.06, 1.05, 2.3, glass, 1.12, 3.1, 0, false);                                 // windscreen
  for (const z of [-1, 1]) box(cab, 0.9, 0.85, 0.05, glass, 0.55, 3.15, z * 1.26, false); // door windows
  box(cab, 0.06, 0.9, 1.5, chassis, 1.12, 1.95, 0, false);                                // grille
  for (let y = 1.6; y <= 2.3; y += 0.17) box(cab, 0.07, 0.04, 1.4, chrome, 1.14, y, 0, false);
  box(cab, 0.3, 0.45, 2.5, chassis, 1.05, 1.1, 0);                                        // bumper
  for (const z of [-0.95, 0.95]) box(cab, 0.06, 0.18, 0.35, lamp, 1.22, 1.25, z, false);  // headlights
  for (const z of [-1.35, 1.35]) { box(cab, 0.05, 0.05, 0.25, chassis, 0.9, 3.3, z * 0.97, false); box(cab, 0.12, 0.45, 0.06, chassis, 0.95, 3.2, z, false); } // mirrors
  for (const z of [-1, 1]) for (const y of [0.85, 1.3]) box(cab, 0.5, 0.05, 0.25, steel, 0.3, y, z * 1.2, false); // steps
  cyl(tractor, 0.1, 1.6, chrome, 3.15, 3.2, -1.0);                                       // exhaust stack
  for (const z of [-0.6, 0, 0.6]) box(cab, 0.12, 0.08, 0.12, amber, -0.1, 4.52, z, false); // roof markers
  g.add(tractor);
  return { g, tractor, wheels, cargo, kingpin };
}
