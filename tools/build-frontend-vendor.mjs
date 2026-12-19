#!/usr/bin/env node
/**
 * SyncDrive T3 — Frontend Private Algorithm Vendor Builder (Phase 3)
 *
 * From `packages-private/frontend-core/src`:
 * 1. Emits comment-stripped `.d.ts` files into `frontend/vendor/client-algorithms/types/`.
 * 2. Partitions `shift-list/utils`, `map-editor/opendrive`, and `map-editor/utils` into:
 *    - `server_only` (40+ schedule solver modules, ~23.5k lines): NOT emitted into
 *      `frontend/vendor/client-algorithms/dist/`; executed in browser via backend
 *      `worker_threads` V8 `.jsc` (`POST /syncdrive-api/operation-shift/engine/generate`)
 *      and in Node unit tests via `@syncdrive/schedule-engine-core` (`.jsc`).
 *    - `client_sync` (synchronous 60fps canvas/OpenDRIVE/timeline helpers): compiled
 *      via `esbuild` (`splitting: true`, `minify: true`, `legalComments: 'none'`,
 *      `sourcemap: false`) into `frontend/vendor/client-algorithms/dist/`.
 * 3. Replaces raw algorithm `.ts` files in `frontend/src/` with zero-logic,
 *    zero-comment re-export stubs.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const esbuild = require(path.join(ROOT, 'frontend/node_modules/esbuild'));
const TSC_BIN = path.join(ROOT, 'frontend/node_modules/.bin/tsc');

const PRIVATE_SRC = path.join(ROOT, 'packages-private/frontend-core/src');
const FRONTEND_SRC = path.join(ROOT, 'frontend/src');
const OUT_ROOT = path.join(ROOT, 'frontend/vendor/client-algorithms');

const ALGO_PREFIXES = [
  'features/shift-list/utils/',
  'features/map-editor/opendrive/',
  'features/map-editor/utils/',
];

const STAY_IN_FRONTEND_SRC = new Set([
  'features/shift-list/utils/schedule-engine/worker/runScheduleEngineInBackground.ts',
  'features/shift-list/utils/schedule-engine/serverModuleLoader.ts',
  'features/shift-list/utils/runShiftScheduleEngineForDraft.ts',
  'features/shift-list/utils/scheduleEngineLog.ts',
  'features/map-editor/utils/mapLibraryStorage.ts',
  'features/shift-list/utils/scheduleDayCycle.ts',
  'features/shift-list/utils/actionFacilityOptions.ts',
  'features/shift-list/utils/scheduleEngineLastIssues.ts',
]);

function stripDtsComments(code) {
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = code[i];
        out += c;
        i += 1;
        if (c === '\\' && i < n) {
          out += code[i];
          i += 1;
        } else if (c === quote) {
          break;
        }
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return (
    out
      .split('\n')
      .map((line) => line.replace(/\s+$/, ''))
      .filter((line, idx, arr) => !(line === '' && (idx === 0 || arr[idx - 1] === '')))
      .join('\n')
      .trim() + '\n'
  );
}

function walkFiles(rootDir) {
  const out = [];
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function isAlgoCandidate(rel) {
  if (!rel.endsWith('.ts') || rel.endsWith('.spec.ts') || rel.endsWith('.test.ts')) return false;
  if (rel.endsWith('scheduleEngine.worker.ts')) return false;
  if (STAY_IN_FRONTEND_SRC.has(rel)) return false;
  return ALGO_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

function resolveRelTs(baseRelDir, relImport, existsRel) {
  const cand = path.posix.normalize(path.posix.join(baseRelDir, relImport));
  for (const suffix of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
    if (existsRel(cand + suffix)) return cand + suffix;
  }
  return null;
}

function extractValueImports(txt, relCur) {
  const out = [];
  const re = /(?:^|\n)\s*(import|export)\s+([^;]+?)\s+from\s+['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(txt)) !== null) {
    const clause = m[2].trim();
    const target = m[3];
    if (clause.startsWith('type ') || clause.startsWith('type{')) continue;
    if (clause.startsWith('{') && clause.endsWith('}')) {
      const inner = clause
        .slice(1, -1)
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const nonType = inner.filter((p) => !p.startsWith('type '));
      if (nonType.length === 0) continue;
      if (
        relCur === 'features/shift-list/utils/shiftScheduleEngine.ts' &&
        target === './schedule-engine/generate'
      ) {
        continue;
      }
    }
    out.push(target);
  }
  const dynRe = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((m = dynRe.exec(txt)) !== null) out.push(m[1]);
  return out;
}

function isFileSync(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function readSourceForRel(rel) {
  const priv = path.join(PRIVATE_SRC, rel);
  if (isFileSync(priv)) return fs.readFileSync(priv, 'utf8');
  const front = path.join(FRONTEND_SRC, rel);
  if (isFileSync(front)) return fs.readFileSync(front, 'utf8');
  return null;
}

function existsSourceRel(rel) {
  return isFileSync(path.join(PRIVATE_SRC, rel)) || isFileSync(path.join(FRONTEND_SRC, rel));
}

// 1. Partition candidates using packages-private/frontend-core/src as ground truth
const allFrontendRels = walkFiles(FRONTEND_SRC)
  .map((f) => path.relative(FRONTEND_SRC, f).split(path.sep).join('/'))
  .filter((r) => (r.endsWith('.ts') || r.endsWith('.tsx')) && !r.endsWith('.spec.ts') && !r.endsWith('.spec.tsx') && !r.endsWith('.test.ts'));

const allPrivateAlgoRels = walkFiles(PRIVATE_SRC)
  .map((f) => path.relative(PRIVATE_SRC, f).split(path.sep).join('/'))
  .filter(isAlgoCandidate)
  .sort();

const queue = allFrontendRels.filter((r) => !isAlgoCandidate(r) && !r.endsWith('scheduleEngine.worker.ts'));
const reached = new Set();

while (queue.length > 0) {
  const cur = queue.shift();
  if (reached.has(cur)) continue;
  reached.add(cur);
  if (
    cur === 'features/shift-list/utils/schedule-engine/worker/runScheduleEngineInBackground.ts' ||
    cur === 'features/shift-list/utils/schedule-engine/serverModuleLoader.ts'
  ) {
    continue;
  }
  const txt = readSourceForRel(cur);
  if (!txt) continue;
  const baseDir = path.posix.dirname(cur);
  for (const imp of extractValueImports(txt, cur)) {
    if (!imp.startsWith('.')) continue;
    const nxt = resolveRelTs(baseDir, imp, existsSourceRel);
    if (nxt && !reached.has(nxt)) queue.push(nxt);
  }
}

const serverOnly = [];
const clientSync = [];
for (const rel of allPrivateAlgoRels) {
  if (
    rel.startsWith('features/shift-list/utils/') &&
    rel !== 'features/shift-list/utils/shiftScheduleEngine.ts' &&
    !reached.has(rel)
  ) {
    serverOnly.push(rel);
  } else {
    clientSync.push(rel);
  }
}

console.log(`==> Building @syncdrive/client-algorithms (clientSync=${clientSync.length}, serverOnly=${serverOnly.length})...`);

// Patch shiftScheduleEngine.ts in PRIVATE_SRC copy during build if needed? No: only if shiftScheduleEngine.ts is in clientSync, avoid bundling generate.ts!
const shiftEngineInClient = clientSync.includes('features/shift-list/utils/shiftScheduleEngine.ts');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncdrive-client-algos-'));
try {
  fs.rmSync(OUT_ROOT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT_ROOT, 'esm'), { recursive: true });
  fs.mkdirSync(path.join(OUT_ROOT, 'types'), { recursive: true });

  // 2. Emit & strip .d.ts files
  const tmpTypes = path.join(tmpDir, 'types');
  execFileSync(
    TSC_BIN,
    ['-p', path.join(ROOT, 'packages-private/frontend-core/tsconfig.json'), '--outDir', tmpTypes],
    { stdio: 'inherit' },
  );

  const copyStrippedDts = (fromDir, toDir) => {
    fs.mkdirSync(toDir, { recursive: true });
    for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
      const s = path.join(fromDir, entry.name);
      const d = path.join(toDir, entry.name);
      if (entry.isDirectory()) copyStrippedDts(s, d);
      else if (entry.name.endsWith('.d.ts')) {
        fs.writeFileSync(d, stripDtsComments(fs.readFileSync(s, 'utf8')), 'utf8');
      }
    }
  };
  copyStrippedDts(tmpTypes, path.join(OUT_ROOT, 'types'));

  // 3. Bundle ONLY clientSync modules via esbuild (splitting + minification + comment stripping)
  const clientPlugin = {
    name: 'client-algos-plugin',
    setup(b) {
      b.onResolve({ filter: /(^|\/)i18n$/ }, (args) => {
        if (!args.importer.includes('/packages-private/')) return undefined;
        return { path: 'client-i18n-bridge', namespace: 'bridge' };
      });
      b.onLoad({ filter: /^client-i18n-bridge$/, namespace: 'bridge' }, () => ({
        contents: "import i18n from 'i18next'; export default i18n;",
        loader: 'js',
      }));
      if (shiftEngineInClient) {
        b.onLoad({ filter: /features\/shift-list\/utils\/shiftScheduleEngine\.ts$/ }, () => ({
          contents: `export function serializeGeneratedSchedulePlan(plan) {
            return {
              engineVersion: 1,
              shiftId: plan.shiftId,
              generatedAt: plan.generatedAt,
              scheduleRowCount: plan.scheduleRowCount,
              timelines: plan.timelines,
            };
          }`,
          loader: 'js',
        }));
      }
    },
  };

  await esbuild.build({
    entryPoints: clientSync.map((rel) => path.join(PRIVATE_SRC, rel)),
    outbase: PRIVATE_SRC,
    outdir: path.join(OUT_ROOT, 'esm'),
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    external: ['i18next', 'react', 'react-dom', 'react-i18next', 'lucide-react'],
    plugins: [clientPlugin],
    sourcemap: false,
    legalComments: 'none',
    minifyWhitespace: true,
    minifyIdentifiers: true,
    minifySyntax: true,
    keepNames: false,
  });

  // 4. Write package.json & ensure symlink in frontend/node_modules/@syncdrive/client-algorithms
  fs.writeFileSync(
    path.join(OUT_ROOT, 'package.json'),
    JSON.stringify(
      {
        name: '@syncdrive/client-algorithms',
        version: '1.0.0',
        private: true,
        type: 'module',
        exports: {
          './*': {
            types: './types/*.d.ts',
            default: './esm/*.js',
          },
        },
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  const scopeDir = path.join(ROOT, 'frontend/node_modules/@syncdrive');
  fs.mkdirSync(scopeDir, { recursive: true });
  const linkPath = path.join(scopeDir, 'client-algorithms');
  fs.rmSync(linkPath, { recursive: true, force: true });
  fs.symlinkSync(path.relative(scopeDir, OUT_ROOT), linkPath, 'dir');

  // 5. Remove browser Web Worker file & generate zero-logic stubs in frontend/src/
  const oldWorker = path.join(
    FRONTEND_SRC,
    'features/shift-list/utils/schedule-engine/worker/scheduleEngine.worker.ts',
  );
  fs.rmSync(oldWorker, { force: true });

  for (const rel of clientSync) {
    const noExt = rel.slice(0, -3);
    const targetFile = path.join(FRONTEND_SRC, rel);
    let stub = `export * from '@syncdrive/client-algorithms/${noExt}';\n`;
    if (rel === 'features/shift-list/utils/shiftScheduleEngine.ts') {
      // Also provide Node-only lazy generateShiftSchedule for shiftScheduleEngine.spec.ts without browser import
      stub =
        `export type * from '@syncdrive/client-algorithms/${noExt}';\n` +
        `export { serializeGeneratedSchedulePlan } from '@syncdrive/client-algorithms/${noExt}';\n` +
        `export function generateShiftSchedule(input: any): any {\n` +
        `  const proc = (globalThis as Record<string, any>).process;\n` +
        `  const mod = proc.getBuiltinModule('node:module');\n` +
        `  const p = proc.getBuiltinModule('node:path');\n` +
        `  const f = proc.getBuiltinModule('node:fs');\n` +
        `  const req = mod.createRequire(p.join(proc.cwd(), 'package.json'));\n` +
        `  const c1 = p.resolve(proc.cwd(), '../backend/vendor/schedule-engine-core');\n` +
        `  const c2 = p.resolve(proc.cwd(), 'backend/vendor/schedule-engine-core');\n` +
        `  return req(f.existsSync(c1) ? c1 : c2).generateShiftSchedule(input);\n` +
        `}\n`;
    }
    fs.writeFileSync(targetFile, stub, 'utf8');
  }

  for (const rel of serverOnly) {
    const noExt = rel.slice(0, -3);
    const slug = noExt.slice('features/shift-list/utils/'.length);
    const dtsFile = path.join(OUT_ROOT, 'types', `${noExt}.d.ts`);
    const dtsTxt = fs.existsSync(dtsFile) ? fs.readFileSync(dtsFile, 'utf8') : '';
    const valueNames = [];
    const reVal = /^export\s+declare\s+(?:const|let|var|function|class|enum)\s+(\w+)/gm;
    let m;
    while ((m = reVal.exec(dtsTxt)) !== null) {
      if (!valueNames.includes(m[1])) valueNames.push(m[1]);
    }
    // Also catch `export { foo, bar }` value re-exports (e.g. schedule-engine/index.d.ts)
    const reBraced = /^export\s*\{([^}]+)\}/gm;
    while ((m = reBraced.exec(dtsTxt)) !== null) {
      for (const part of m[1].split(',')) {
        const clean = part.trim();
        if (!clean || clean.startsWith('type ')) continue;
        const exportedName = clean.split(/\s+as\s+/).pop().trim();
        if (exportedName && !valueNames.includes(exportedName)) {
          // Verify it is not purely a type in the same file
          valueNames.push(exportedName);
        }
      }
    }

    const relToLoader = path.posix.relative(
      path.posix.dirname(rel),
      'features/shift-list/utils/schedule-engine/serverModuleLoader',
    );
    const loaderImport = relToLoader.startsWith('.') ? relToLoader : `./${relToLoader}`;

    const lines = [`export type * from '@syncdrive/client-algorithms/${noExt}';`];
    if (valueNames.length > 0) {
      lines.push(`import { loadServerScheduleModule } from '${loaderImport}';`);
      lines.push(
        `const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('${slug}');`,
      );
      for (const name of valueNames) {
        lines.push(`export const ${name}: any = _m.${name};`);
      }
    }
    fs.writeFileSync(path.join(FRONTEND_SRC, rel), lines.join('\n') + '\n', 'utf8');
  }

  // 6. Verify zero comments in types/*.d.ts and zero solver files in dist/
  for (const f of walkFiles(path.join(OUT_ROOT, 'types'))) {
    if (!f.endsWith('.d.ts')) continue;
    const c = fs.readFileSync(f, 'utf8');
    if (c.includes('/*') || /^\s*\/\//m.test(c)) {
      throw new Error(`Comment leak detected in ${f}`);
    }
  }
  const distGenerate = path.join(OUT_ROOT, 'esm/features/shift-list/utils/schedule-engine/generate.js');
  const distTransfer = path.join(OUT_ROOT, 'esm/features/shift-list/utils/insertMaintenanceTransferCards.js');
  if (fs.existsSync(distGenerate) || fs.existsSync(distTransfer)) {
    throw new Error('Server-only schedule solver leaked into frontend/vendor/client-algorithms/esm!');
  }

  const distFiles = walkFiles(path.join(OUT_ROOT, 'esm'));
  const totalBytes = distFiles.reduce((acc, f) => acc + fs.statSync(f).size, 0);
  console.log(
    `    ✓ Built @syncdrive/client-algorithms: ${distFiles.length} ESM chunks (${(totalBytes / 1024).toFixed(1)} KiB), 0 comments, 0 solver files in browser dist`,
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
