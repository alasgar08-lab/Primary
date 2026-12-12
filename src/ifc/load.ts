import type { IfcParseResult, WorkerOut } from './types';

export function parseIfc(data: ArrayBuffer, onProgress?: (done: number, total: number) => void): Promise<IfcParseResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./ifc.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent<WorkerOut>) => {
      const m = ev.data;
      if (m.type === 'progress') onProgress?.(m.done, m.total);
      else { worker.terminate(); m.type === 'done' ? resolve(m.result) : reject(new Error(m.message)); }
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'IFC worker failed')); };
    // Copy so the caller keeps its buffer (it is also written to the project folder).
    const copy = data.slice(0);
    worker.postMessage({ data: copy, wasmPath: new URL('wasm/', document.baseURI).href }, [copy]);
  });
}
