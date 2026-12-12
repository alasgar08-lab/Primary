// Crane library, project cranes and logistics inputs (spec §1.5, §1.6, items 4, 6, 9, 12, 14, 18).
import type { Vec2 } from '../site/types';

/** One crane configuration (model × jib × reeving). Units: m, t, m/min, rad/min, THB. */
export interface CraneType {
  id: string;
  name: string;
  manufacturer: string;
  /** Jib length of this configuration, and the model family's jib range. */
  jib: number;
  minJib: number;
  maxJib: number;
  reeving: number | null;
  /** Smallest trolley radius; capacity of the first chart row applies from here. */
  minRadius: number;
  /** [radius m, capacity t] sorted by radius; capacity non-increasing. */
  loadChart: [number, number][];
  /** [load t, hook speed m/min] sorted by load. Empty hook uses the lightest-load speed. */
  hoistCurve: [number, number][];
  /** Slew speed (rad/min). */
  slewRadPerMin: number | null;
  trolleyMPerMin: number | null;
  counterJib: number | null;
  /** Default height under hook (m above crane base) — copied to project cranes. */
  defaultHookHeight: number;
  /** Square base / foundation side (m). */
  baseSize: number;
  /** Mobilisation, foundation, erection and dismantling (THB per crane). */
  fixedCost: number | null;
  /** Rental + operator (THB per hour on site). */
  variableCostPerHour: number | null;
  source: string;
  notes?: string;
}

/** A crane slot in the project. Type and position can each be fixed by the user or left to the optimizer. */
export interface ProjectCrane {
  id: string;
  name: string;
  typeMode: 'fixed' | 'optimize';
  /** typeMode 'fixed': the chosen type. */
  typeId: string | null;
  /** typeMode 'optimize': candidate types (empty = every library type). */
  candidateTypeIds: string[];
  positionMode: 'fixed' | 'optimize';
  position: Vec2 | null;
  /** Height under hook above ground (m), set up front (spec: height is not optimized). */
  hookHeight: number;
}

export interface CraneSettings {
  /** Minimum plan clearance between jibs of two cranes at any time (m). */
  jibBuffer: number;
  /** Height difference that lets jibs overlap (upper jib passes over the lower crane's jib). */
  verticalSeparation: number;
  /** Time buffer between two cranes using a shared swing area (min). */
  timeBufferMin: number;
  /** Crane-side fixed time per lift: hook-on checks, signals (min). */
  liftSetupMin: number;
  /** Capacity utilisation limit applied to the chart (e.g. 0.9 = 90 %). */
  capacityFactor: number;
  /** Rigging/spreader mass added to every lift (t). */
  riggingMass: number;
  /** Hook block + slings/belts between hook and element (m). Used for clearance and collision checks. */
  slingHeight: number;
  /** Simultaneous-motion factors α (trolley/slew) and β (horizontal/vertical), Zhang et al. */
  alpha: number;
  beta: number;
}

export interface LogisticsSettings {
  fleetSize: number;
  /** Max elements per trailer trip and payload (t). */
  maxPiecesPerTrip: number;
  payloadT: number;
  /** One-way plant → gate travel time (min), off site. */
  travelMin: number;
  speedOnSiteKmh: number;
  /** Overall truck length, tractor front to trailer rear (m). */
  truckLengthM: number;
  /** Clear gap kept behind the truck ahead while queueing on a site road (m, rear of the one ahead to the front of the next). */
  queueGapM: number;
  gateHeadwayMin: number;
  /** How far the optimizer may move a trip's gate time (min). */
  maxArrivalShiftMin: number;
  /** Working day (minutes from midnight). */
  workStart: number;
  workEnd: number;
  /** Fuel use while driving and while idling on site (L/h); equal by default (spec item 14). */
  fuelDriveLph: number;
  fuelIdleLph: number;
  dieselTHBPerL: number;
  emissionKgPerL: number;
  tripCostTHB: number;
  trailerHourlyTHB: number;
  /** Extra handling at the storage yard: crane time (min) and cost (THB) per element. */
  yardHandlingMin: number;
  yardHandlingTHB: number;
}

export interface CraneData {
  library: CraneType[];
  cranes: ProjectCrane[];
  settings: CraneSettings;
}

export const defaultCraneSettings = (): CraneSettings => ({
  jibBuffer: 3, verticalSeparation: 4, timeBufferMin: 1, liftSetupMin: 4, capacityFactor: 1, riggingMass: 0.5, slingHeight: 2, alpha: 0.25, beta: 0.75,
});

export const defaultLogistics = (): LogisticsSettings => ({
  fleetSize: 4, maxPiecesPerTrip: 2, payloadT: 30, travelMin: 45, speedOnSiteKmh: 10, truckLengthM: 16.5, queueGapM: 17, gateHeadwayMin: 2, maxArrivalShiftMin: 60,
  workStart: 8 * 60, workEnd: 17 * 60, fuelDriveLph: 12, fuelIdleLph: 12, dieselTHBPerL: 32, emissionKgPerL: 2.68,
  tripCostTHB: 3500, trailerHourlyTHB: 600, yardHandlingMin: 6, yardHandlingTHB: 800,
});

export const defaultCraneData = (): CraneData => ({ library: [], cranes: [], settings: defaultCraneSettings() });

export const newCraneType = (id: string): CraneType => ({
  id, name: 'New crane', manufacturer: '', jib: 50, minJib: 30, maxJib: 60, reeving: 2, minRadius: 2.5,
  loadChart: [[15, 10], [50, 2]], hoistCurve: [[0, 80], [10, 30]], slewRadPerMin: 3.77, trolleyMPerMin: 80, counterJib: 18,
  defaultHookHeight: 40, baseSize: 6, fixedCost: null, variableCostPerHour: null, source: 'User',
});

export const newProjectCrane = (id: string, n: number): ProjectCrane => ({
  id, name: `TC${n}`, typeMode: 'optimize', typeId: null, candidateTypeIds: [], positionMode: 'optimize', position: null, hookHeight: 40,
});

// ---------- calculations ----------

/** Chart capacity at radius r (t), conservative: value of the first chart row with radius ≥ r.
 *  Below the first row (down to minRadius) the first row's capacity applies. Null outside the chart. */
export function capacityAt(t: Pick<CraneType, 'loadChart' | 'minRadius' | 'jib'>, r: number, factor = 1): number | null {
  const c = t.loadChart;
  if (!c.length || !Number.isFinite(r) || r < t.minRadius - 1e-9 || r > Math.min(c[c.length - 1][0], t.jib) + 1e-9) return null;
  const row = c.find(([rr]) => rr + 1e-9 >= r);
  return row ? row[1] * factor : null;
}

export const maxCapacity = (t: CraneType) => (t.loadChart.length ? Math.max(...t.loadChart.map((x) => x[1])) : 0);
export const maxRadius = (t: CraneType) => (t.loadChart.length ? Math.min(t.loadChart[t.loadChart.length - 1][0], t.jib) : 0);

/** Hook speed (m/min) for a load (t): linear between curve points, clamped at the ends. */
export function hoistSpeed(t: Pick<CraneType, 'hoistCurve'>, load: number): number | null {
  const c = t.hoistCurve;
  if (!c.length) return null;
  if (load <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (load <= c[i][0]) { const [l0, v0] = c[i - 1], [l1, v1] = c[i]; return v0 + ((v1 - v0) * (load - l0)) / (l1 - l0 || 1); }
  }
  return c[c.length - 1][1];
}

export type Issue = { field: string; code: string; severity: 'error' | 'warn' };

/** Problems that block calculation (error) or deserve a look (warn). */
export function validateCraneType(t: CraneType): Issue[] {
  const out: Issue[] = [];
  const e = (field: string, code: string, severity: Issue['severity'] = 'error') => out.push({ field, code, severity });
  if (!t.name.trim()) e('name', 'required');
  if (!(t.jib > 0)) e('jib', 'positive');
  if (t.minJib > t.maxJib) e('minJib', 'minGtMax');
  if (t.jib < t.minJib - 1e-9 || t.jib > t.maxJib + 1e-9) e('jib', 'outsideRange');
  if (t.loadChart.length < 2) e('loadChart', 'tooShort');
  for (let i = 0; i < t.loadChart.length; i++) {
    const [r, c] = t.loadChart[i];
    if (!(r > 0) || !(c > 0)) { e('loadChart', 'positive'); break; }
    if (i && r <= t.loadChart[i - 1][0]) { e('loadChart', 'radiusOrder'); break; }
    if (i && c > t.loadChart[i - 1][1] + 1e-9) { e('loadChart', 'capacityRises'); break; }
  }
  if (t.loadChart.length && t.loadChart[t.loadChart.length - 1][0] < t.jib - 0.05) e('loadChart', 'shortOfJib', 'warn');
  // Min radius is the trolley's closest approach to the mast (2–4 m on most cranes), not where the chart's first row
  // sits: inside it the crane lifts nothing, so a value like 35 m leaves every element near the tower unliftable.
  if (t.minRadius > 6) e('minRadius', 'minRadiusLarge', 'warn');
  if (!t.hoistCurve.length) e('hoistCurve', 'required');
  if (!(Number(t.slewRadPerMin) > 0)) e('slewRadPerMin', 'required');
  if (!(Number(t.trolleyMPerMin) > 0)) e('trolleyMPerMin', 'required');
  if (t.fixedCost == null) e('fixedCost', 'missingCost', 'warn');
  if (t.variableCostPerHour == null) e('variableCostPerHour', 'missingCost', 'warn');
  if (!(t.defaultHookHeight > 0)) e('defaultHookHeight', 'positive');
  return out;
}

/** Parse two numeric columns pasted from Excel / PDF text ("radius<TAB>capacity" per line). */
export function parseTable(text: string): [number, number][] {
  return text.split(/\r?\n/).map((l) => l.trim().replace(/,(?=\d{3}\b)/g, '')).filter(Boolean)
    .map((l) => l.split(/[\t;, ]+/).map(Number).filter(Number.isFinite))
    .filter((n) => n.length >= 2).map((n) => [n[0], n[1]] as [number, number])
    .sort((a, b) => a[0] - b[0]);
}

/** Site carbon per trailer trip (spec item 14): minutes on site × L/h × EF; driving and idling split. */
export function tripCarbon(l: LogisticsSettings, driveMin: number, idleMin: number) {
  const litres = (driveMin * l.fuelDriveLph + idleMin * l.fuelIdleLph) / 60;
  return { litres, kgCO2e: litres * l.emissionKgPerL, fuelTHB: litres * l.dieselTHBPerL };
}

/** Older files stored the slew speed in °/min (slewDegPerMin): convert it to rad/min. */
export function migrateCraneType<T extends Partial<CraneType>>(t: T): T {
  const old = (t as { slewDegPerMin?: number | null }).slewDegPerMin;
  if (old === undefined) return t;
  const { slewDegPerMin: _drop, ...rest } = t as T & { slewDegPerMin?: number | null };
  void _drop;
  return { ...rest, slewRadPerMin: rest.slewRadPerMin ?? (old == null ? null : Math.round(((old * Math.PI) / 180) * 1e4) / 1e4) } as T;
}
