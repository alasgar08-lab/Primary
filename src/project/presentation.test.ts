import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseProject } from './schema';
import { buildProblem } from '../engine/model';
import { baselinePlan } from '../engine/plan';
import { simulate } from '../engine/simulate';
import { projectCandidates } from '../site/derived';
import { unzip, zip } from '../export/csv';
import { parseSnapshot, snapshotJson } from './presentation';

const demo = parseProject(JSON.parse(readFileSync('samples/Demo Project/project.json', 'utf8')));

describe('presentation file', () => {
  it('keeps the plan (Maps, Infinity) and simulation result exactly through JSON', () => {
    const prob = buildProblem(demo);
    const plan = baselinePlan(prob, demo.plan, projectCandidates(demo).points);
    const res = simulate(prob, plan);
    const back = parseSnapshot<{ plan: typeof plan; res: typeof res }>(snapshotJson({ plan, res, x: [Infinity, -Infinity] }));
    expect(back.plan.assign instanceof Map).toBe(true);
    expect([...back.plan.assign.entries()]).toEqual([...plan.assign.entries()]);
    expect(back.res.objectives).toEqual(res.objectives);
    expect(back.res.trips.length).toBe(res.trips.length);
    expect((parseSnapshot<{ x: number[] }>(snapshotJson({ x: [Infinity, -Infinity] }))).x).toEqual([Infinity, -Infinity]);
    // Playback from the snapshot equals a fresh simulation of the stored plan.
    expect(simulate(prob, back.plan).objectives).toEqual(res.objectives);
  });
  it('round-trips files through the stored zip', () => {
    const bin = new Uint8Array([0, 1, 2, 250, 255]);
    const z = unzip(zip([{ name: 'a.json', data: '{"ก":1}' }, { name: 'model.ifc', data: bin }]));
    expect(new TextDecoder().decode(z.get('a.json'))).toBe('{"ก":1}');
    expect([...z.get('model.ifc')!]).toEqual([...bin]);
  });
});
