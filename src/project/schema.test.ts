import { describe, expect, it } from 'vitest';
import { elementWeight, groundZ, guessStage, isFoundation, newProject, parseProject, SCHEMA_VERSION, type ElementRecord } from './schema';

const el = (over: Partial<ElementRecord> = {}): ElementRecord => ({
  expressId: 1, guid: 'g', name: 'C1', ifcType: 'IfcColumn', storey: 'L1', center: [0, 0, 0], min: [0, 0, 0], max: [1, 1, 1],
  volume: 0.85, isPrecast: true, weightOverride: null, stage: 0, rigMinutes: null, installMinutes: null, ...over,
});

describe('schema', () => {
  it('guesses assembly stage from IFC type in any case', () => {
    expect(guessStage('IfcColumn')).toBe(0);
    expect(guessStage('IFCWALLSTANDARDCASE')).toBe(0);
    expect(guessStage('IfcBeam')).toBe(1);
    expect(guessStage('IfcSlab')).toBe(2);
  });

  it('computes weight from volume × density unless overridden', () => {
    const s = newProject('x').settings;
    expect(elementWeight(el(), s)).toBeCloseTo(0.85 * 2.4);
    expect(elementWeight(el({ weightOverride: 3 }), s)).toBe(3);
  });

  it('round-trips and fills missing settings', () => {
    const p = newProject('Tower');
    const back = parseProject(JSON.parse(JSON.stringify({ ...p, settings: { densityTPerM3: 2.5 } })));
    expect(back.name).toBe('Tower');
    expect(back.settings.densityTPerM3).toBe(2.5);
    expect(back.settings.defaultRigMinutes[1]).toBe(5);
  });

  it('puts auto ground at the bottom of the slab on ground, with piles exported as slabs below it', () => {
    const p = newProject('g');
    const z = (lo: number, hi: number) => ({ min: [0, 0, lo] as [number, number, number], max: [1, 1, hi] as [number, number, number] });
    // Building1-like: piles and caps as IfcSlab, "Foundation Slab" = slab on ground (0.00..0.30), some caps reach its top
    p.elements = [
      el({ ifcType: 'IfcSlab', name: 'M_Pile-Steel Pipe:500mm Diameter:1', storey: 'Ground Floor', ...z(-6.9, -0.9) }),
      el({ ifcType: 'IfcSlab', name: 'M_Pile Cap-2 Pile:800 x 1800 x 900mm:2', storey: 'Ground Floor', ...z(-0.9, 0.3) }),
      el({ ifcType: 'IfcSlab', name: 'Foundation Slab:300mm Foundation Slab:3', storey: 'Ground Floor', ...z(0, 0.3) }),
      el({ ifcType: 'IfcColumn', name: 'Column:4', storey: 'Ground Floor', ...z(0.3, 4) }),
    ];
    expect(groundZ(p)).toBeCloseTo(0);
    // Building2-like: foundation storey (piles, caps, lift pit), ground beams below the road slab
    p.elements = [
      el({ ifcType: 'IfcSlab', name: 'DPT_เสาเข็มเจาะ:D-0.50 ม.:1', storey: 'ระดับฐานราก', ...z(-9.35, -3.25) }),
      el({ ifcType: 'IfcSlab', name: 'DPT_Pile Cap-2 Pile:F2:2', storey: 'ระดับฐานราก', ...z(-2.25, -1.35) }),
      el({ ifcType: 'IfcWallStandardCase', name: 'Basic Wall:ผนังลิฟท์:3', storey: 'ระดับฐานราก', ...z(-2.55, 0) }),
      el({ ifcType: 'IfcBeam', name: 'Beam:GB1_0.25x0.40 ม.:4', storey: 'ระดับถนนภายใน', ...z(-1.75, -1.15) }),
      el({ ifcType: 'IfcSlab', name: 'Floor:S4_0.10 ม.:5', storey: 'ระดับถนนภายใน', ...z(-1.25, -1.15) }),
      el({ ifcType: 'IfcSlab', name: 'Floor:S1:6', storey: 'ระดับพื้นชั้นที่ 2', ...z(3.7, 3.8) }),
    ];
    expect(groundZ(p)).toBeCloseTo(-1.25);
    // Building3-like: a buried septic tank and drain pipe far below the ground slab must not count
    p.elements = [
      el({ ifcType: 'IfcSlab', name: 'RSB - เสาเข็ม คอร.:1', storey: 'ระดับดินเดิม', ...z(-7.85, -1.95) }),
      el({ ifcType: 'IfcColumn', name: 'C1_200x200:2', storey: 'ระดับดินเดิม', ...z(-1.45, -0.1) }),
      el({ ifcType: 'IfcFlowTerminal', name: 'ถังบำบัดน้ำเสีย:3', storey: 'ระดับพื้นชั้น 1', ...z(-2.11, -0.5) }),
      el({ ifcType: 'IfcFlowSegment', name: 'Pipe Types:ท่อ RCP:4', storey: 'ระดับพื้นชั้น 1', ...z(-0.97, -0.62) }),
      el({ ifcType: 'IfcSlab', name: 'Floor:Generic 150:5', storey: 'ระดับดินเดิม', ...z(-0.6, -0.35) }),
    ];
    expect(groundZ(p)).toBeCloseTo(-0.6);
    // No ground slab (suspended floors only): lowest element
    p.elements = [el({ ifcType: 'IfcColumn', ...z(0, 4) }), el({ ifcType: 'IfcSlab', ...z(4, 4.2) })];
    expect(groundZ(p)).toBeCloseTo(0);
    expect(isFoundation({ ifcType: 'IfcPile', name: 'P1' })).toBe(true);
    expect(isFoundation({ ifcType: 'IfcColumn', name: 'C1' })).toBe(false);
    p.settings.groundElevation = 0.5;
    expect(groundZ(p)).toBe(0.5);
  });

  it('rejects files from a newer schema or without required fields', () => {
    expect(() => parseProject({ schemaVersion: SCHEMA_VERSION + 1, name: 'a', elements: [] })).toThrow(/newer/);
    expect(() => parseProject({ name: 'a' })).toThrow(/schemaVersion/);
    expect(() => parseProject({ schemaVersion: 1 })).toThrow(/name or elements/);
  });
});
