#!/usr/bin/env node
// Build the simulator install package for the installer:
//   dist-releases/repo/simulator/syncdrive-t3-simulator-<version>.tar.gz
//   dist-releases/repo/simulator/latest.json   ({ manifest, signature }, signed with the release key)
// Also copies both into USB-安裝包/simulator/ so a USB install needs no network.
//
// The code is protected: server.js + src/ are bundled into one V8 bytecode file (same method as the
// engine cores) and public/ is minified without comments. No source, scripts, tests or docs are packed.
//
// Usage: node tools/build-simulator-package.mjs [path/to/syncdrive_t3_simulator]
import { execFileSync, spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PROD_AMD64_IMAGE, compileJscInDocker, generateLoaderJs, resolveDockerBin } from './bytecode.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const simRoot = path.resolve(process.argv[2] ?? path.join(repoRoot, '..', 'syncdrive_t3_simulator'));
const keyPath = path.join(os.homedir(), '.syncdrive', 'release-signing.key');
const esbuild = createRequire(import.meta.url)(path.join(repoRoot, 'frontend/node_modules/esbuild'));

if (!fs.existsSync(path.join(simRoot, 'server.js'))) throw new Error(`simulator not found at ${simRoot}`);
if (!fs.existsSync(keyPath)) throw new Error(`release signing key missing: ${keyPath}`);

const pkg = JSON.parse(fs.readFileSync(path.join(simRoot, 'package.json'), 'utf8'));
const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '');
const version = `${pkg.version}+${stamp}`;
const fileName = `syncdrive-t3-simulator-${version}.tar.gz`;

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-pkg-'));
// data/ (credentials, logs, recordings) stays on the dev machine.
for (const name of ['package.json', 'package-lock.json', 'public']) fs.cpSync(path.join(simRoot, name), path.join(stage, name), { recursive: true });
// Production dependencies only (mqtt, busboy): pure JS, so installing on macOS is fine for the Linux target.
execFileSync('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: stage, stdio: 'inherit' });
fs.rmSync(path.join(stage, 'package-lock.json'));
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ name: pkg.name, version: pkg.version, private: true, main: 'server.js', dependencies: pkg.dependencies }, null, 2) + '\n');

// Web assets: classic scripts share globals, so only locals are renamed (esbuild keeps top-level names).
for (const name of fs.readdirSync(path.join(stage, 'public'))) {
  const file = path.join(stage, 'public', name);
  const loader = { '.js': 'js', '.css': 'css' }[path.extname(name)];
  if (loader) {
    const { code } = await esbuild.transform(fs.readFileSync(file, 'utf8'), { loader, minify: true, legalComments: 'none', charset: 'utf8' });
    fs.writeFileSync(file, code);
  } else if (name.endsWith('.html')) {
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, ''));
  }
}

// Server: one bundle, compiled to bytecode for the backend image it runs in (linux/amd64, Node 20).
const bundle = await esbuild.build({
  entryPoints: [path.join(simRoot, 'server.js')],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: Object.keys(pkg.dependencies),
  minify: true,
  legalComments: 'none',
  // The bytecode file sits in bin/, one level below the install root.
  banner: { js: "const __simRoot = require('node:path').join(__dirname, '..');" },
  plugins: [
    {
      name: 'keep-dirname',
      setup(build) {
        // Bundled files all see the bundle's __dirname; give each one back its original folder.
        build.onLoad({ filter: /\.js$/ }, (args) => {
          const dir = path.relative(simRoot, path.dirname(args.path));
          if (dir.startsWith('..') || dir.includes('node_modules')) return undefined;
          const code = fs.readFileSync(args.path, 'utf8').replace(/^#!.*/, '');
          return code.includes('__dirname') ? { contents: `var __dirname = __simRoot + ${JSON.stringify(dir ? `/${dir}` : '')};\n${code}`, loader: 'js' } : undefined;
        });
      },
    },
  ],
});
const docker = resolveDockerBin();
if (!docker) throw new Error('需要 Docker 才能編譯模擬器');
// shortcut: only the Node 20 / amd64 build is shipped, add targets when the backend image changes its Node version.
const compiled = compileJscInDocker(docker, 'linux/amd64', PROD_AMD64_IMAGE, bundle.outputFiles[0].text);
fs.mkdirSync(path.join(stage, 'bin'));
fs.writeFileSync(path.join(stage, 'bin', `core.${compiled.tag}.jsc`), Buffer.from(compiled.base64, 'base64'));
fs.writeFileSync(path.join(stage, 'server.js'), generateLoaderJs('syncdrive-t3-simulator'));

// The package must start in that same Node, from the protected files alone.
const smoke = spawnSync(
  docker.docker,
  ['run', '--rm', '--platform', 'linux/amd64', '-v', `${stage}:/pkg:ro`, PROD_AMD64_IMAGE, 'sh', '-c',
    'cp -r /pkg /sim && cd /sim && (node server.js > /tmp/log 2>&1 &) && for i in $(seq 1 60); do wget -qO- http://127.0.0.1:4300/api/state > /tmp/state 2>/dev/null && wget -qO- http://127.0.0.1:4300/ | grep -q "<html" && echo SMOKE_OK && exit 0; sleep 1; done; cat /tmp/log; exit 1'],
  { encoding: 'utf8', env: { ...process.env, PATH: docker.envPath } },
);
if (!smoke.stdout.includes('SMOKE_OK')) throw new Error(`simulator package does not start:\n${smoke.stdout}${smoke.stderr}`);

const outDir = path.join(repoRoot, 'dist-releases', 'repo', 'simulator');
fs.mkdirSync(outDir, { recursive: true });
for (const old of fs.readdirSync(outDir)) fs.rmSync(path.join(outDir, old), { force: true });
const outFile = path.join(outDir, fileName);
execFileSync('tar', ['--no-xattrs', '-czf', outFile, '-C', stage, '.'], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
fs.rmSync(stage, { recursive: true, force: true });

const bytes = fs.statSync(outFile).size;
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(outFile)).digest('hex');
const manifest = JSON.stringify({ version, fileName, sha256, bytes, builtAt: new Date().toISOString() });
const signature = crypto.sign(null, Buffer.from(manifest, 'utf8'), crypto.createPrivateKey(fs.readFileSync(keyPath, 'utf8'))).toString('base64');
fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify({ manifest, signature }, null, 2) + '\n');

const usbDir = path.join(repoRoot, 'USB-安裝包', 'simulator');
if (fs.existsSync(path.dirname(usbDir))) {
  fs.rmSync(usbDir, { recursive: true, force: true });
  fs.mkdirSync(usbDir, { recursive: true });
  for (const f of [fileName, 'latest.json']) fs.copyFileSync(path.join(outDir, f), path.join(usbDir, f));
}
console.log(`simulator ${version}: ${outFile} (${(bytes / 1048576).toFixed(1)} MB, sha256 ${sha256.slice(0, 16)})`);
