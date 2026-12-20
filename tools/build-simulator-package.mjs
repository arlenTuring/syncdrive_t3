#!/usr/bin/env node
// Build the simulator install package for the installer:
//   dist-releases/repo/simulator/syncdrive-t3-simulator-<version>.tar.gz
//   dist-releases/repo/simulator/latest.json   ({ manifest, signature }, signed with the release key)
// Also copies both into USB-安裝包/simulator/ so a USB install needs no network.
//
// Usage: node tools/build-simulator-package.mjs [path/to/syncdrive_t3_simulator]
import { execFileSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const simRoot = path.resolve(process.argv[2] ?? path.join(repoRoot, '..', 'syncdrive_t3_simulator'));
const keyPath = path.join(os.homedir(), '.syncdrive', 'release-signing.key');
// Code and built web assets only; data/ (credentials, logs, recordings) stays on the dev machine.
const INCLUDE = ['server.js', 'package.json', 'package-lock.json', 'src', 'public', 'scripts', '.env.example', 'README.md', '操作說明.md'];

if (!fs.existsSync(path.join(simRoot, 'server.js'))) throw new Error(`simulator not found at ${simRoot}`);
if (!fs.existsSync(keyPath)) throw new Error(`release signing key missing: ${keyPath}`);

const pkg = JSON.parse(fs.readFileSync(path.join(simRoot, 'package.json'), 'utf8'));
const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '');
const version = `${pkg.version}+${stamp}`;
const fileName = `syncdrive-t3-simulator-${version}.tar.gz`;

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-pkg-'));
for (const name of INCLUDE) {
  const src = path.join(simRoot, name);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(stage, name), { recursive: true });
}
// Production dependencies only (mqtt, busboy): pure JS, so installing on macOS is fine for the Linux target.
execFileSync('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: stage, stdio: 'inherit' });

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
