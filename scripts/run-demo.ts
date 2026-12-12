// Quick engine run on the demo project: npx vite-node scripts/run-demo.ts
import { readFileSync } from 'node:fs';
import { parseProject } from '../src/project/schema';
import { buildProblem, clock } from '../src/engine/model';
import { baselinePlan } from '../src/engine/plan';
import { simulate } from '../src/engine/simulate';
import { projectCandidates } from '../src/site/derived';

const p = parseProject(JSON.parse(readFileSync('samples/Demo Project/project.json', 'utf8')));
const t0 = performance.now();
const prob = buildProblem(p);
const cands = projectCandidates(p).points;
const plan = baselinePlan(prob, p.plan, cands);
const r = simulate(prob, plan);
const ms = performance.now() - t0;
const fmt = (m: number) => { const c = clock(m, p.logistics); return `D${c.day} ${c.hhmm}`; };
console.log(`lifts ${prob.lifts.length}, preds avg ${(prob.lifts.reduce((a, l) => a + l.preds.length, 0) / prob.lifts.length).toFixed(2)}, candidates ${cands.length}, ${ms.toFixed(0)} ms`);
console.log('cranes', plan.cranes.map((c, i) => `${c.name} ${c.type.name} @${c.pos.map((v) => v.toFixed(1))} (${plan.craneSource[i]})`));
console.log('unliftable', plan.unliftable.length, 'reordered', plan.reordered, 'trips', plan.trips.length);
console.log('objectives', { time: `${r.objectives.time.toFixed(1)} min = ${fmt(r.objectives.time)}`, cost: Math.round(r.objectives.cost), carbon: r.objectives.carbon.toFixed(1), congestion: r.objectives.congestion.toFixed(1) });
console.log('cost breakdown', Object.fromEntries(Object.entries(r.costBreakdown).map(([k, v]) => [k, Math.round(v)])));
console.log('cranes', r.cranes.map((c) => `${c.name}: ${c.ops} ops, util ${(c.utilisation * 100).toFixed(0)}%, conflict wait ${c.conflictWaitMin.toFixed(1)}`));
console.log('violations', r.violations.slice(0, 8), r.violations.length);
const o = r.ops[0]; console.log('first op', { ...o, from: undefined, sweep: undefined });
console.log('trips sample', r.trips.slice(0, 3).map((t) => ({ id: t.id, truck: t.truck, gateIn: t.gateIn.toFixed(1), atBay: t.atBay.toFixed(1), firstLift: t.firstLift.toFixed(1), gateOut: t.gateOut.toFixed(1), idle: t.idleMin.toFixed(1), co2: t.kgCO2e.toFixed(2), waits: [t.gateWait, t.bayWait, t.liftWait].map((x) => x.toFixed(1)) })));
