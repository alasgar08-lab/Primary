// Copies web-ifc WASM binaries into public/wasm so Vite serves them as static files.
import { mkdirSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'web-ifc');
const dst = join(root, 'public', 'wasm');
if (!existsSync(src)) {
  console.log('[copy-wasm] web-ifc not installed yet, skipping');
  process.exit(0);
}
mkdirSync(dst, { recursive: true });
for (const f of readdirSync(src)) {
  if (f.endsWith('.wasm')) {
    copyFileSync(join(src, f), join(dst, f));
    console.log('[copy-wasm] copied', f);
  }
}
