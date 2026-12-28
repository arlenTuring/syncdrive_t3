#!/usr/bin/env node
/**
 * SyncDrive T3 — Private Core Package Builder (Phase 1 & Phase 2)
 *
 * Compiles TypeScript packages in `packages-private/<name>` into binary V8
 * bytecode libraries under `backend/vendor/<name>`:
 *   - Stripped TypeScript `.d.ts` declarations (all comments & JSDoc removed)
 *   - Multi-platform V8 `--no-lazy` `.jsc` binaries (Host Node + Linux x64/arm64 Node 20 Alpine)
 *   - Zero-dependency Node `vm.Script` bytecode loader (`index.js`) with V8
 *     versionHash verification and CPU feature flagHash normalization
 *   - Zero `.ts` / `.js` algorithm source or source maps in output
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  PROD_AMD64_IMAGE,
  PROD_ARM64_IMAGE,
  compileJscInDocker,
  compileJscOnHost,
  generateLoaderJs,
  resolveDockerBin,
} from './bytecode.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const esbuild = require(path.join(ROOT, 'frontend/node_modules/esbuild'));
const TSC_BIN = path.join(ROOT, 'backend/node_modules/.bin/tsc');

// Topological dependency order
const PACKAGES = [
  {
    dirName: 'track-topology-core',
    npmName: '@syncdrive/track-topology-core',
    version: '1.0.0',
    description: 'SyncDrive T3 OpenDRIVE Track Generation, Junction Topology & Track Motion Physics Core Binary SDK',
    sampleFn: 'buildTrackGraph',
    minExports: 10,
    customDts: 'src/index.d.ts',
  },
  {
    dirName: 'schedule-safety-core',
    npmName: '@syncdrive/schedule-safety-core',
    version: '1.0.0',
    description: 'SyncDrive T3 Schedule Safety Verification, Timetable Expansion & Facility Core Binary SDK',
    sampleFn: 'expandTimetableTrips',
    minExports: 25,
  },
  {
    dirName: 'dispatch-rotation-core',
    npmName: '@syncdrive/dispatch-rotation-core',
    version: '1.0.0',
    description: 'SyncDrive T3 Dispatch, Daily Plan, Vehicle Rotation & Run-Schedule Core Binary SDK',
    sampleFn: 'buildDailyReport',
    minExports: 100,
    dependencies: {
      '@syncdrive/schedule-safety-core': '*',
    },
  },
  {
    dirName: 'telemetry-eta-core',
    npmName: '@syncdrive/telemetry-eta-core',
    version: '1.0.0',
    description: 'SyncDrive T3 Vehicle/Station ETA, Operation Metrics, Liveness & mTLS Certificate Core Binary SDK',
    sampleFn: 'positiveSerialNumber',
    minExports: 25,
    dependencies: {
      '@syncdrive/dispatch-rotation-core': '*',
    },
  },
  {
    dirName: 'runtime-security-media',
    npmName: '@syncdrive/runtime-security-media',
    version: '1.0.0',
    description: 'SyncDrive T3 SQL Sandbox Guard, Concurrency Revision, NTP Probe & Video Security Core Binary SDK',
    sampleFn: 'readerGrantStatements',
    minExports: 30,
  },
  {
    dirName: 'schedule-engine-core',
    npmName: '@syncdrive/schedule-engine-core',
    version: '1.0.0',
    description: 'SyncDrive T3 Automated Schedule Engine & Conflict Resolution Solver Core Binary SDK',
    sampleFn: 'generateShiftSchedule',
    minExports: 5,
    customDts: 'src/index.d.ts',
  },
];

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

function ensureNodeModulesLink(pkg, outRoot) {
  const scopeDir = path.join(ROOT, 'backend/node_modules/@syncdrive');
  fs.mkdirSync(scopeDir, { recursive: true });
  const linkPath = path.join(scopeDir, pkg.dirName);
  try {
    fs.rmSync(linkPath, { recursive: true, force: true });
  } catch {}
  fs.symlinkSync(path.relative(scopeDir, outRoot), linkPath, 'dir');
}

function assertNoCommentsInDir(dirPath) {
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      assertNoCommentsInDir(full);
    } else if (entry.name.endsWith('.d.ts')) {
      const content = fs.readFileSync(full, 'utf8');
      if (content.includes('/*') || /^\s*\/\//m.test(content)) {
        throw new Error(`Comment leak detected in ${full}`);
      }
    }
  }
}

const frontendCoreStubI18n = {
  name: 'stub-i18n',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /(^|\/)i18n$/ }, (args) => {
      if (!args.importer.includes('/packages-private/')) return undefined;
      return { path: 'i18n-stub', namespace: 'stub' };
    });
    pluginBuild.onResolve({ filter: /^react$/ }, (args) => {
      if (!args.importer.includes('/packages-private/')) return undefined;
      return { path: 'react-stub', namespace: 'stub' };
    });
    pluginBuild.onLoad({ filter: /^i18n-stub$/, namespace: 'stub' }, () => ({
      contents: `import zhTW from ${JSON.stringify(path.join(ROOT, 'frontend/src/i18n/locales/zh-TW.ts'))};
const lookup = (key) => {
  let cur = zhTW;
  for (const part of String(key).split('.')) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return typeof cur === 'string' ? cur : undefined;
};
const interp = (str, opts) => (!opts || typeof opts !== 'object') ? str : str.replace(/\\{\\{(\\w+)\\}\\}/g, (_, k) => opts[k] !== undefined ? String(opts[k]) : '{{' + k + '}}');
const i18n = {
  language: 'zh-TW',
  resolvedLanguage: 'zh-TW',
  isInitialized: true,
  exists: (key) => lookup(key) !== undefined,
  addResourceBundle: () => {},
  hasResourceBundle: () => true,
  on: () => {},
  off: () => {},
  t: (key, opts) => {
    const found = lookup(key);
    if (found !== undefined) return interp(found, opts);
    if (opts && typeof opts.defaultValue === 'string') return interp(opts.defaultValue, opts);
    return String(key);
  },
};
export default i18n;`,
      resolveDir: path.join(ROOT, 'frontend'),
      loader: 'ts',
    }));
    pluginBuild.onLoad({ filter: /^react-stub$/, namespace: 'stub' }, () => ({
      contents:
        'export class Component {} export const Children = { toArray: (c) => (Array.isArray(c) ? c : c != null ? [c] : []), map: (c, fn) => (Array.isArray(c) ? c.map(fn) : []), count: (c) => (Array.isArray(c) ? c.length : c != null ? 1 : 0) }; export const act = (fn) => fn?.(); export const createContext = (d) => ({ Provider: null, Consumer: null, _currentValue: d }); export const createElement = () => null; export const forwardRef = (fn) => fn; export const isValidElement = () => false; export const useState = (init) => [typeof init === "function" ? init() : init, () => {}]; export const useCallback = (f) => f; export const useContext = (c) => c?._currentValue; export const useEffect = () => {}; export const useEffectEvent = (f) => f; export const useId = () => "id"; export const useLayoutEffect = () => {}; export const useMemo = (f) => f(); export const useRef = (v) => ({ current: v }); export const useSyncExternalStore = (_s, get) => get?.();',
      loader: 'js',
    }));
  },
};

const frontendCoreSideEffectFree = {
  name: 'frontend-core-side-effect-free',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^\./ }, async (args) => {
      if (args.pluginData?.skipSideEffectFree) return undefined;
      if (!args.resolveDir.includes('/packages-private/')) return undefined;
      const resolved = await pluginBuild.resolve(args.path, {
        resolveDir: args.resolveDir,
        kind: args.kind,
        importer: args.importer,
        pluginData: { skipSideEffectFree: true },
      });
      if (resolved.errors.length > 0 || !resolved.path.includes('/packages-private/frontend-core/')) {
        return undefined;
      }
      return { path: resolved.path, sideEffects: false };
    });
  },
};

async function buildPackage(pkg, dockerInfo) {
  const srcRoot = path.join(ROOT, 'packages-private', pkg.dirName);
  const outRoot = path.join(ROOT, 'backend', 'vendor', pkg.dirName);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `syncdrive-${pkg.dirName}-`));

  try {
    console.log(`==> Building ${pkg.npmName}...`);
    fs.rmSync(outRoot, { recursive: true, force: true });
    fs.mkdirSync(path.join(outRoot, 'bin'), { recursive: true });
    fs.mkdirSync(path.join(outRoot, 'types'), { recursive: true });

    // 1. Emit & strip .d.ts files
    if (pkg.customDts) {
      const stripped = stripDtsComments(fs.readFileSync(path.join(srcRoot, pkg.customDts), 'utf8'));
      fs.writeFileSync(path.join(outRoot, 'types', 'index.d.ts'), stripped, 'utf8');
    } else {
      const tmpTypesDir = path.join(tmpDir, 'types');
      execFileSync(TSC_BIN, ['-p', path.join(srcRoot, 'tsconfig.json'), '--outDir', tmpTypesDir], {
        stdio: 'inherit',
      });

      const copyStrippedDts = (fromDir, toDir) => {
        fs.mkdirSync(toDir, { recursive: true });
        for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
          const srcPath = path.join(fromDir, entry.name);
          const dstPath = path.join(toDir, entry.name);
          if (entry.isDirectory()) {
            copyStrippedDts(srcPath, dstPath);
          } else if (entry.name.endsWith('.d.ts')) {
            const stripped = stripDtsComments(fs.readFileSync(srcPath, 'utf8'));
            fs.writeFileSync(dstPath, stripped, 'utf8');
          }
        }
      };
      copyStrippedDts(tmpTypesDir, path.join(outRoot, 'types'));
    }

    // 2. Bundle & minify TypeScript into an in-memory CommonJS bundle
    const bundleResult = await esbuild.build({
      entryPoints: [path.join(srcRoot, 'src/index.ts')],
      bundle: true,
      write: false,
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      external: ['@nestjs/*', 'node-forge', '@syncdrive/*'],
      plugins: [frontendCoreStubI18n, frontendCoreSideEffectFree],
      sourcemap: false,
      legalComments: 'none',
      minifyWhitespace: true,
      minifyIdentifiers: true,
      minifySyntax: true,
      keepNames: false,
    });
    const minifiedJs = bundleResult.outputFiles[0].text;

    // 3. Compile V8 bytecode binaries across host + production Docker targets
    const targets = [...compileJscOnHost(minifiedJs)];
    if (dockerInfo) {
      targets.push(compileJscInDocker(dockerInfo, 'linux/amd64', PROD_AMD64_IMAGE, minifiedJs));
      targets.push(compileJscInDocker(dockerInfo, 'linux/arm64', PROD_ARM64_IMAGE, minifiedJs));
    } else {
      console.warn('WARN: Docker not found; only host .jsc binary was built.');
    }

    const writtenTags = new Set();
    for (const target of targets) {
      if (writtenTags.has(target.tag)) continue;
      writtenTags.add(target.tag);
      const binFile = path.join(outRoot, 'bin', `core.${target.tag}.jsc`);
      const buf = Buffer.from(target.base64, 'base64');
      fs.writeFileSync(binFile, buf);
      console.log(
        `    + bin/core.${target.tag}.jsc (${(buf.length / 1024).toFixed(1)} KiB, Node ${target.node}, V8 ${target.v8}, hash 0x${target.versionHash})`,
      );
    }

    // 4. Write loader index.js & package.json
    fs.writeFileSync(path.join(outRoot, 'index.js'), generateLoaderJs(pkg.npmName), 'utf8');
    fs.writeFileSync(
      path.join(outRoot, 'package.json'),
      JSON.stringify(
        {
          name: pkg.npmName,
          version: pkg.version,
          private: true,
          description: pkg.description,
          type: 'commonjs',
          main: './index.js',
          types: './types/index.d.ts',
          exports: {
            '.': {
              types: './types/index.d.ts',
              default: './index.js',
            },
          },
          files: ['index.js', 'bin', 'types'],
          ...(pkg.dependencies ? { dependencies: pkg.dependencies } : {}),
        },
        null,
        2,
      ) + '\n',
      'utf8',
    );

    ensureNodeModulesLink(pkg, outRoot);

    // 5. Security & runtime verification
    assertNoCommentsInDir(path.join(outRoot, 'types'));

    const smokeExtra =
      pkg.dirName === 'schedule-engine-core'
        ? `
         const smokeRes = pkg.generateShiftScheduleVariant({
           shiftId: 'SMOKE-SHIFT',
           draft: {
             scheduleInfo: { name: '冒煙測試班表' },
             timeTemplate: { templateId: 'TT-SMOKE', attributeIntervals: {} },
             maintenanceTask: { skipped: false, taskId: 'MT-SMOKE' },
             routeGroups: { mapId: 't3-main-version', selectedRoutes: [], scheduleRowCount: 2 },
           },
           templateBody: {
             attributes: [{ id: 'a1', name: '一般', headwaySeconds: 300 }],
             intervals: [{ id: 'i1', attributeId: 'a1', startMinute: 360, endMinute: 480 }],
             tasks: [
               { id: 't1', row: 1, taskType: 'passenger', startMinute: 360, endMinute: 480 },
               { id: 't2', row: 2, taskType: 'maneuver', startMinute: 360, endMinute: 480 },
             ],
           },
           maintenanceTaskBody: {
             editorVersion: 2,
             charging: { enabled: true, triggerBatteryPercent: 30, upperLimitPercent: 90 },
           },
           pointTopology: { nodes: [], edges: [] },
           areas: [],
         }, 'base');
         if (!smokeRes || !smokeRes.report) {
           throw new Error('schedule-engine-core smoke test returned invalid result');
         }`
        : '';

    const verifyOut = execFileSync(
      process.execPath,
      [
        '--no-flush-bytecode',
        '-e',
        `const pkg = require(${JSON.stringify(outRoot)});
         const keys = Object.keys(pkg);
         if (keys.length < ${pkg.minExports}) throw new Error('Unexpectedly few exports: ' + keys.length);
         const fn = pkg[${JSON.stringify(pkg.sampleFn)}];
         if (typeof fn !== 'function') throw new Error('Missing sample function ${pkg.sampleFn}');
         const srcLeak = fn.toString().trim();
         if (srcLeak !== '') throw new Error('Function source leaked: ' + srcLeak.slice(0, 80));${smokeExtra}
         console.log('    ✓ Smoke test passed from cwd=/ (' + keys.length + ' runtime exports, fn.toString() === "")');`,
      ],
      {
        cwd: '/',
        encoding: 'utf8',
        env: { ...process.env, NODE_PATH: path.join(ROOT, 'backend/node_modules') },
      },
    );
    process.stdout.write(verifyOut);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const dockerInfo = resolveDockerBin();
const filterArg = process.argv[2];
for (const pkg of PACKAGES) {
  if (filterArg && pkg.dirName !== filterArg && pkg.npmName !== filterArg) continue;
  await buildPackage(pkg, dockerInfo);
}
