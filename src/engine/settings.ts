// Plan settings stored in the project (no imports: the project schema depends on this file).
export type Direction = 'xAsc' | 'xDesc' | 'yAsc' | 'yDesc';
export type Route = 'direct' | 'yard';
/** User choice: fixed route, or 'auto' = the optimizer decides (spec item 8). */
export type RouteChoice = Route | 'auto';
export type ObjectiveId = 'time' | 'cost' | 'carbon' | 'congestion';

/** Spec item 5: install from one side to the other, user order, or optimizer order. */
export interface SequenceSettings {
  mode: 'direction' | 'manual';
  direction: Direction;
  /** Width of the bands that sweep across the floor (m). */
  bandWidth: number;
  /** true: all columns of a floor, then beams, then slabs. false: finish each band before moving on. */
  stageFirst: boolean;
  /** Manual priority per element id (lower first); missing ids follow by direction. */
  manualOrder: Record<string, number>;
}

export interface PlanSettings {
  sequence: SequenceSettings;
  /** Route per IFC type and per element (element wins; missing = direct). */
  routeByType: Record<string, RouteChoice>;
  routeByElement: Record<string, RouteChoice>;
  /** Last optimizer decision for 'auto' elements (id → route), and the objective it used. */
  autoRoutes: Record<string, Route>;
  routeObjective: ObjectiveId;
  /** How early stock trips (via yard) arrive ahead of need (min). */
  yardLeadMin: number;
}

export const defaultPlanSettings = (): PlanSettings => ({
  sequence: { mode: 'direction', direction: 'xAsc', bandWidth: 8, stageFirst: false, manualOrder: {} },
  routeByType: {}, routeByElement: {}, autoRoutes: {}, routeObjective: 'time', yardLeadMin: 60,
});

// ---- Optimizer settings (spec §6, items 9–12, 15) ----
export type AlgoId = 'nsga2' | 'memetic' | 'nsga3' | 'moead' | 'mopso' | 'single-ga';
export const MULTI_ALGOS: AlgoId[] = ['nsga2', 'memetic', 'nsga3', 'moead', 'mopso'];

export interface OptimizeSettings {
  objectives: ObjectiveId[];
  algorithms: AlgoId[];
  populationSize: number;
  generations: number;
  seeds: number[];
  compute: 'cpu' | 'gpu';
  /** Parallel runs (worker threads). */
  threads: number;
  /** user = the plan's own sequence; direction = optimizer picks one of the four sweep directions;
   *  optimize = optimizer orders elements freely (supports still respected). */
  sequenceMode: 'user' | 'direction' | 'optimize';
}

export const defaultOptimizeSettings = (): OptimizeSettings => ({
  objectives: ['time', 'cost', 'carbon'], algorithms: ['nsga2'], populationSize: 40, generations: 30, seeds: [1], compute: 'cpu', threads: 0, sequenceMode: 'user',
});
