// Batch optimizer runs without the app window (a PC, a cloud VM, any machine with Node.js). Guide: BATCH-RUN.md
//
//   npm run batch -- <project folder | folder of project folders> [more folders]
//                    [--algos all|nsga2,moead,…] [--seeds 1-30] [--pop 500] [--gen 500] [--threads 8]
//                    [--objectives time,cost,carbon] [--sequence user|direction|optimize]
//
// Anything not given comes from the project's own Optimize settings (project.json). Every algorithm × seed runs in
// its own process, `--threads` at a time. Each finished run is kept in runs/batch-parts/<settings>/, so a stopped
// batch picks up where it left off when started again with the same settings. When all runs of a project are done
// they are joined into runs/opt-batch-….json: the same run file the app writes, opened on the Results page.
import { spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProject, type Project } from '../src/project/schema';
import { defaultOptimizeSettings, MULTI_ALGOS, type AlgoId, type OptimizeSettings } from '../src/engine/optimize';
import { runSpecs } from '../src/engine/pool';
import { parseSeeds } from '../src/engine/seeds';
import { projectCandidates } from '../src/site/derived';

const RUN_FORMAT = 'pco-optimization'; // as src/results/session.ts
const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const VITE_NODE = join(ROOT, 'node_modules', 'vite-node', 'vite-node.mjs');
const ALL_ALGOS: AlgoId[] = [...MULTI_ALGOS, 'single-ga'];

// ---------- arguments ----------
const args = process.argv.slice(2);
const flags: Record<string, string> = {};
const paths: string[] = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--') continue;
  if (a.startsWith('--')) { const [k, v] = a.slice(2).split('='); flags[k] = v ?? args[++i] ?? ''; } else paths.push(a);
}
if (!paths.length || flags.help != null) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 10).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(paths.length ? 0 : 1);
}
const fail = (msg: string): never => { console.error('✗ ' + msg); process.exit(1); };
const num = (k: string) => { if (flags[k] == null) return undefined; const n = Number(flags[k]); if (!Number.isInteger(n) || n < 1) fail(`--${k} must be a whole number ≥ 1 (got "${flags[k]}")`); return n; };

/** Project folders: a folder with project.json, or every subfolder that has one. */
const folders: string[] = [];
for (const p of paths) {
  const f = resolve(p);
  if (!existsSync(f)) fail(`Folder not found: ${f}`);
  if (existsSync(join(f, 'project.json'))) { folders.push(f); continue; }
  const subs = readdirSync(f).map((n) => join(f, n)).filter((d) => statSync(d).isDirectory() && existsSync(join(d, 'project.json'))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!subs.length) fail(`No project.json in ${f} or its subfolders`);
  folders.push(...subs);
}

function settingsFor(project: Project): OptimizeSettings {
  const s: OptimizeSettings = { ...defaultOptimizeSettings(), ...(project.optimize ?? {}) };
  if (flags.algos) {
    const list = flags.algos === 'all' ? [...MULTI_ALGOS] : flags.algos.split(',').map((x) => x.trim()) as AlgoId[];
    for (const a of list) if (!ALL_ALGOS.includes(a)) fail(`Unknown algorithm "${a}" (use ${ALL_ALGOS.join(', ')} or all)`);
    s.algorithms = list;
  }
  if (flags.seeds) { const seeds = parseSeeds(flags.seeds); if (!seeds.length) fail(`--seeds: no seed numbers in "${flags.seeds}"`); s.seeds = seeds; }
  s.populationSize = num('pop') ?? s.populationSize;
  s.generations = num('gen') ?? s.generations;
  if (flags.objectives) s.objectives = flags.objectives.split(',').map((x) => x.trim()) as OptimizeSettings['objectives'];
  if (flags.sequence) s.sequenceMode = flags.sequence as OptimizeSettings['sequenceMode'];
  s.compute = 'cpu';
  return s;
}

// ---------- jobs ----------
interface Site { folder: string; name: string; project: Project; settings: OptimizeSettings; tag: string; partsDir: string; specs: { algorithm: AlgoId; seed: number; part: string }[]; errors: number }
interface Job { site: Site; algorithm: AlgoId; seed: number; part: string; tries: number }
const sites: Site[] = folders.map((folder) => {
  let project: Project;
  try { project = parseProject(JSON.parse(readFileSync(join(folder, 'project.json'), 'utf8'))); } catch (e) { return fail(`${folder}: cannot read project.json (${e instanceof Error ? e.message : e})`); }
  const settings = settingsFor(project);
  const tag = `p${settings.populationSize}-g${settings.generations}-${settings.objectives.join('+')}-${settings.sequenceMode}`;
  const partsDir = join(folder, 'runs', 'batch-parts', tag);
  mkdirSync(partsDir, { recursive: true });
  for (const n of readdirSync(partsDir)) if (n.endsWith('.tmp') || n.endsWith('.job.json')) rmSync(join(partsDir, n)); // left by a stopped batch
  const specs = runSpecs(settings).map((r) => ({ algorithm: r.algorithm, seed: r.seed, part: join(partsDir, `${r.algorithm}-s${r.seed}.json`) }));
  return { folder, name: folder.split(/[\\/]/).pop()!, project, settings, tag, partsDir, specs, errors: 0 };
});
const queue: Job[] = sites.flatMap((site) => site.specs.filter((s) => !existsSync(s.part)).map((s) => ({ site, ...s, tries: 0 })));
const total = sites.reduce((a, s) => a + s.specs.length, 0);
const threads = Math.max(1, Math.min(num('threads') ?? Math.max(1, availableParallelism() - 1), Math.max(1, queue.length)));
const log = (site: Site, msg: string) => { appendFileSync(join(site.folder, 'runs', 'batch-log.txt'), `${new Date().toISOString()}  ${msg}\n`); };

console.log(`PCO batch · ${sites.length} project(s) · ${total} runs (${total - queue.length} already done) · ${threads} at a time`);
for (const s of sites) console.log(`  ${s.name}: ${s.settings.algorithms.join(',')} × seeds ${s.settings.seeds.length} · pop ${s.settings.populationSize} · gen ${s.settings.generations} · ${s.settings.objectives.join('+')}`);

// ---------- joining finished runs into one run file per project ----------
function join1(site: Site) {
  if (site.errors || !site.specs.every((s) => existsSync(s.part))) return;
  const mark = join(site.partsDir, 'joined.json');
  let previous: string | null = null;
  if (existsSync(mark)) { const m = JSON.parse(readFileSync(mark, 'utf8')); const newest = Math.max(...site.specs.map((s) => statSync(s.part).mtimeMs)); if (m.count === site.specs.length && existsSync(join(site.folder, 'runs', m.file)) && statSync(mark).mtimeMs >= newest) return; previous = m.file; }
  const first = JSON.parse(readFileSync(site.specs[0].part, 'utf8'));
  const name = `opt-batch-${site.tag}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const out = join(site.folder, 'runs', name), tmp = out + '.tmp';
  // Written piece by piece: a big batch can exceed what one string may hold.
  const fd = openSync(tmp, 'w');
  writeSync(fd, `{"format":${JSON.stringify(RUN_FORMAT)},"version":2,"createdAt":${JSON.stringify(new Date().toISOString())},"batch":true,"settings":${JSON.stringify(site.settings)},"tableInfo":${JSON.stringify(first.table ?? { used: 'cpu', ms: 0, size: 0 })},"project":${JSON.stringify(site.project)},"cands":${JSON.stringify(projectCandidates(site.project).points)},"outputs":[`);
  site.specs.forEach((s, i) => writeSync(fd, (i ? ',' : '') + readFileSync(s.part, 'utf8')));
  writeSync(fd, ']}');
  closeSync(fd);
  renameSync(tmp, out);
  writeFileSync(mark, JSON.stringify({ file: name, count: site.specs.length }));
  if (previous && previous !== name) rmSync(join(site.folder, 'runs', previous), { force: true }); // replaced by the new join
  const mb = statSync(out).size / 1e6;
  log(site, `joined ${site.specs.length} runs → runs/${name} (${mb.toFixed(1)} MB)`);
  console.log(`✓ ${site.name}: all ${site.specs.length} runs done → runs/${name} (${mb.toFixed(1)} MB)`);
}

// ---------- running ----------
const t0 = Date.now();
const running = new Map<ChildProcess, { job: Job; evals: number; budget: number }>();
let done = 0, evalsDone = 0;
const fmtH = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

function start(job: Job) {
  const jobFile = job.part.replace(/\.json$/, '.job.json');
  writeFileSync(jobFile, JSON.stringify({ folder: job.site.folder, settings: job.site.settings, algorithm: job.algorithm, seed: job.seed, out: job.part }));
  const child = spawn(process.execPath, [VITE_NODE, join(ROOT, 'scripts', 'pco-run-one.ts'), jobFile], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const st = { job, evals: 0, budget: job.site.settings.populationSize * (job.site.settings.generations + 1) };
  running.set(child, st);
  let buf = '', err = '';
  child.stdout!.on('data', (d) => {
    buf += d; const lines = buf.split('\n'); buf = lines.pop()!;
    for (const l of lines) { try { const m = JSON.parse(l); if (m.evals != null) { st.evals = m.evals; st.budget = m.budget; } } catch { /* other output */ } }
  });
  child.stderr!.on('data', (d) => { err = (err + d).slice(-2000); });
  child.on('exit', (code) => {
    running.delete(child);
    try { rmSync(jobFile, { force: true }); } catch { /* ignore */ }
    const label = `${job.site.name} ${job.algorithm} seed ${job.seed}`;
    if (code === 0 && existsSync(job.part)) {
      done++; evalsDone += st.budget;
      log(job.site, `done ${job.algorithm} seed ${job.seed}`);
      join1(job.site);
    } else if (job.tries < 1) {
      job.tries++; queue.push(job);
      log(job.site, `failed ${job.algorithm} seed ${job.seed} (exit ${code}), will retry: ${err.trim().split('\n').pop()}`);
    } else {
      job.site.errors++;
      log(job.site, `FAILED ${job.algorithm} seed ${job.seed} (exit ${code}): ${err.trim()}`);
      console.error(`✗ ${label} failed twice — see ${join(job.site.folder, 'runs', 'batch-log.txt')}`);
    }
    next();
  });
}
function next() {
  while (running.size < threads && queue.length) start(queue.shift()!);
  if (!running.size && !queue.length) finish();
}
function report() {
  const live = [...running.values()].reduce((a, r) => a + r.evals, 0);
  const left = queue.reduce((a, j) => a + j.site.settings.populationSize * (j.site.settings.generations + 1), 0) + [...running.values()].reduce((a, r) => a + r.budget - r.evals, 0);
  const rate = (evalsDone + live) / Math.max(1, Date.now() - t0);
  const eta = rate > 0 ? fmtH(left / rate) : '—';
  console.log(`[${fmtH(Date.now() - t0)}] runs done ${total - queue.length - running.size}/${total} · running ${[...running.values()].map((r) => `${r.job.site.name}:${r.job.algorithm}#${r.job.seed} ${Math.round((r.evals / r.budget) * 100)}%`).join(' ')} · about ${eta} left`);
}
let ticker: NodeJS.Timeout | null = null;
function finish() {
  if (ticker) clearInterval(ticker);
  for (const s of sites) join1(s);
  const bad = sites.filter((s) => s.errors);
  console.log(`${bad.length ? '✗' : '✓'} finished in ${fmtH(Date.now() - t0)} · ${done} run(s) this time${bad.length ? ` · failed in: ${bad.map((s) => s.name).join(', ')}` : ''}`);
  process.exit(bad.length ? 2 : 0);
}
process.on('SIGINT', () => { console.log('\nStopping… finished runs are kept; start the same command again to continue.'); for (const c of running.keys()) c.kill(); process.exit(130); });

if (!queue.length) finish();
ticker = setInterval(report, Number(flags.every ?? 30) * 1000);
next();
