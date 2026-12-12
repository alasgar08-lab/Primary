// Detect compute resources available to the browser (spec: CPU/GPU switch).
export interface HardwareInfo {
  threads: number;
  memoryGB: number | null;
  gpu: { available: boolean; name: string; reason?: string };
}

type GpuAdapterInfo = { vendor?: string; architecture?: string; device?: string; description?: string };
type GpuAdapter = { info?: GpuAdapterInfo; isFallbackAdapter?: boolean };
type GpuNav = { gpu?: { requestAdapter(o?: { powerPreference?: string }): Promise<GpuAdapter | null> } };

export async function detectHardware(): Promise<HardwareInfo> {
  const nav = navigator as Navigator & GpuNav & { deviceMemory?: number };
  const info: HardwareInfo = {
    threads: nav.hardwareConcurrency || 1,
    memoryGB: nav.deviceMemory ?? null,
    gpu: { available: false, name: '' },
  };
  try {
    if (!nav.gpu) throw new Error('WebGPU unsupported');
    const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('No GPU adapter');
    const i = adapter.info ?? {};
    info.gpu.name = [i.description, i.vendor, i.architecture].filter(Boolean).join(' · ') || 'WebGPU adapter';
    info.gpu.available = !(adapter.isFallbackAdapter);
    if (!info.gpu.available) info.gpu.reason = 'Software adapter only';
  } catch (e) {
    info.gpu.reason = e instanceof Error ? e.message : String(e);
  }
  return info;
}
