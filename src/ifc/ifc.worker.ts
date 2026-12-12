/// <reference lib="webworker" />
// Parses an IFC file off the main thread with web-ifc. One merged mesh per IFC product.
import { IfcAPI } from 'web-ifc';
import { parseModel } from './parse';
import type { WorkerIn, WorkerOut } from './types';

const post = (m: WorkerOut, transfer: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(m, transfer);

self.onmessage = async (ev: MessageEvent<WorkerIn>) => {
  const api = new IfcAPI();
  try {
    api.SetWasmPath(ev.data.wasmPath, true);
    await api.Init(undefined, true);
    post({ type: 'progress', stage: 'open', done: 0, total: 1 });
    const result = parseModel(api, new Uint8Array(ev.data.data), (done, total) => post({ type: 'progress', stage: 'geometry', done, total }));
    const transfer: Transferable[] = result.meshes.flatMap((m) => [m.pos.buffer, m.nor.buffer, m.idx.buffer]);
    post({ type: 'done', result }, transfer);
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
