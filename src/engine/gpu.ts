// WebGPU radius table (candidate crane positions × lifts/bays/yards), as in GCrane's GCCompute300.
// Only this precompute runs on the GPU; scheduling, collision checks and the algorithms run on CPU threads.
import { cpuRadiusTable, type RadiusTable, type RunOutput } from './optimize';
import type { Vec2 } from '../site/types';

const SHADER = /* wgsl */ `
struct Dims { a: u32, b: u32, _p0: u32, _p1: u32 };
@group(0) @binding(0) var<storage, read> cand: array<vec2<f32>>;
@group(0) @binding(1) var<storage, read> pts: array<vec2<f32>>;
@group(0) @binding(2) var<storage, read_write> outR: array<f32>;
@group(0) @binding(3) var<uniform> dims: Dims;
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let k = gid.x;
  if (k >= dims.a * dims.b) { return; }
  let d = cand[k / dims.b] - pts[k % dims.b];
  outR[k] = sqrt(dot(d, d));
}`;

type Gpu = { requestAdapter(o?: object): Promise<GPUAdapterLike | null> };
type GPUAdapterLike = { requestDevice(): Promise<GPUDeviceLike>; isFallbackAdapter?: boolean };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GPUDeviceLike = any;

export async function radiusTable(cands: Vec2[], pts: Vec2[], want: 'cpu' | 'gpu'): Promise<{ table: RadiusTable; info: RunOutput['table'] }> {
  const size = cands.length * pts.length;
  const t0 = performance.now();
  if (want === 'gpu') {
    try {
      const gpu = (navigator as Navigator & { gpu?: Gpu }).gpu;
      if (!gpu) throw new Error('WebGPU unavailable');
      const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter || adapter.isFallbackAdapter) throw new Error('No hardware GPU adapter');
      const device = await adapter.requestDevice();
      const U = (globalThis as unknown as { GPUBufferUsage: Record<string, number> }).GPUBufferUsage;
      // Work relative to the first candidate so f32 keeps sub-millimetre precision with survey-size coordinates.
      const o = cands[0] ?? [0, 0];
      const pack = (xs: Vec2[]) => { const a = new Float32Array(Math.max(2, xs.length * 2)); xs.forEach((q, i) => { a[i * 2] = q[0] - o[0]; a[i * 2 + 1] = q[1] - o[1]; }); return a; };
      const a = pack(cands), b = pack(pts), bytes = Math.max(16, size * 4);
      const mk = (n: number, usage: number) => device.createBuffer({ size: Math.max(16, Math.ceil(n / 4) * 4), usage });
      const ba = mk(a.byteLength, U.STORAGE | U.COPY_DST), bb = mk(b.byteLength, U.STORAGE | U.COPY_DST);
      const out = mk(bytes, U.STORAGE | U.COPY_SRC), read = mk(bytes, U.COPY_DST | U.MAP_READ), dims = mk(16, U.UNIFORM | U.COPY_DST);
      device.queue.writeBuffer(ba, 0, a); device.queue.writeBuffer(bb, 0, b); device.queue.writeBuffer(dims, 0, new Uint32Array([cands.length, pts.length, 0, 0]));
      const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ code: SHADER }), entryPoint: 'main' } });
      const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [ba, bb, out, dims].map((buffer, binding) => ({ binding, resource: { buffer } })) });
      const enc = device.createCommandEncoder(), pass = enc.beginComputePass();
      pass.setPipeline(pipeline); pass.setBindGroup(0, group); pass.dispatchWorkgroups(Math.ceil(size / 128)); pass.end();
      enc.copyBufferToBuffer(out, 0, read, 0, bytes);
      device.queue.submit([enc.finish()]);
      await read.mapAsync((globalThis as unknown as { GPUMapMode: { READ: number } }).GPUMapMode.READ);
      const data = new Float32Array(read.getMappedRange().slice(0, size * 4));
      read.unmap(); device.destroy();
      if (data.some((x) => !Number.isFinite(x))) throw new Error('GPU returned invalid values');
      return { table: { data, points: pts.length }, info: { used: 'gpu', ms: performance.now() - t0, size } };
    } catch (e) {
      const table = cpuRadiusTable(cands, pts);
      return { table, info: { used: 'cpu', ms: performance.now() - t0, size, note: `GPU fallback: ${e instanceof Error ? e.message : String(e)}` } };
    }
  }
  return { table: cpuRadiusTable(cands, pts), info: { used: 'cpu', ms: performance.now() - t0, size } };
}
