/**
 * V8 bytecode helpers shared by build-private-packages.mjs (engine cores) and
 * build-simulator-package.mjs (simulator): compile a minified CommonJS bundle to `.jsc`
 * and generate the loader that runs it without shipping any source.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const PROD_AMD64_IMAGE =
  'node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293';
export const PROD_ARM64_IMAGE = 'node:20.20.2-alpine';

export function resolveDockerBin() {
  const envPath = `/Applications/Docker.app/Contents/Resources/bin:/usr/local/bin:${process.env.PATH ?? ''}`;
  for (const dir of envPath.split(':')) {
    if (!dir) continue;
    const candidate = path.join(dir, 'docker');
    if (fs.existsSync(candidate)) return { docker: candidate, envPath };
  }
  return null;
}

const COMPILER_SNIPPET = `
const fs = require('node:fs');
const vm = require('node:vm');
const v8 = require('node:v8');
const Module = require('node:module');

v8.setFlagsFromString('--no-lazy');
try { v8.setFlagsFromString('--no-flush-bytecode'); } catch {}

const jsSource = fs.readFileSync(0, 'utf8');
const wrapped = '(function (exports, require, module, __filename, __dirname, process, Buffer, setTimeout, clearTimeout, setInterval, clearInterval) { ' + jsSource + '\\n});';
const script = new vm.Script(wrapped, { filename: 'core.jsc', produceCachedData: true });
const cached = script.createCachedData();
if (!cached || cached.length === 0) {
  throw new Error('Failed to produce V8 cachedData');
}
const header = Buffer.alloc(8);
header.write('SDJ1', 0, 4, 'ascii');
header.writeUInt32LE(wrapped.length, 4);

const v8Parts = process.versions.v8.split('.');
const tag = process.platform + '-' + process.arch + '-v8-' + v8Parts[0] + '.' + v8Parts[1];
const payload = Buffer.concat([header, cached]);
process.stdout.write(JSON.stringify({
  tag,
  node: process.version,
  v8: process.versions.v8,
  versionHash: cached.readUInt32LE(4).toString(16),
  base64: payload.toString('base64'),
}));
`;

function compileJscWithNodeBin(nodeBin, minifiedJs) {
  const stdout = execFileSync(nodeBin, ['-e', COMPILER_SNIPPET], {
    input: minifiedJs,
    maxBuffer: 64 * 1024 * 1024,
  }).toString('utf8');
  return JSON.parse(stdout);
}

export function compileJscOnHost(minifiedJs) {
  const results = [compileJscWithNodeBin(process.execPath, minifiedJs)];
  const extraNodes = ['/usr/local/bin/node'];
  const home = process.env.HOME;
  if (home && fs.existsSync(path.join(home, '.nvm/versions/node'))) {
    for (const ver of fs.readdirSync(path.join(home, '.nvm/versions/node'))) {
      extraNodes.push(path.join(home, '.nvm/versions/node', ver, 'bin/node'));
    }
  }
  for (const bin of extraNodes) {
    if (bin !== process.execPath && fs.existsSync(bin)) {
      try {
        results.push(compileJscWithNodeBin(bin, minifiedJs));
      } catch {}
    }
  }
  return results;
}

export function compileJscInDocker(dockerInfo, platform, image, minifiedJs) {
  const stdout = execFileSync(
    dockerInfo.docker,
    ['run', '--rm', '-i', '--platform', platform, image, 'node', '-e', COMPILER_SNIPPET],
    {
      input: minifiedJs,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, PATH: dockerInfo.envPath },
    },
  ).toString('utf8');
  return JSON.parse(stdout);
}

export function generateLoaderJs(npmName) {
  return `'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const v8 = require('node:v8');

if (!global.__SYNCDRIVE_BYTECODE_PINNED__) {
  global.__SYNCDRIVE_BYTECODE_PINNED__ = true;
  try { v8.setFlagsFromString('--no-flush-bytecode'); } catch {}
}

function loadBytecodeModule() {
  const binDir = path.join(__dirname, 'bin');
  const v8Parts = process.versions.v8.split('.');
  const exactName = 'core.' + process.platform + '-' + process.arch + '-v8-' + v8Parts[0] + '.' + v8Parts[1] + '.jsc';
  const probe = new vm.Script('""', { produceCachedData: true }).createCachedData();
  const hostVersionHash = probe.readUInt32LE(4);

  const archToken = '-' + process.arch + '-';
  const candidates = [];
  const exactPath = path.join(binDir, exactName);
  if (fs.existsSync(exactPath)) candidates.push(exactPath);
  if (fs.existsSync(binDir)) {
    for (const entry of fs.readdirSync(binDir).sort()) {
      if (!entry.endsWith('.jsc') || !entry.includes(archToken)) continue;
      const full = path.join(binDir, entry);
      if (full !== exactPath) candidates.push(full);
    }
  }

  let selectedPath = null;
  let selectedBuf = null;
  for (const file of candidates) {
    const buf = fs.readFileSync(file);
    if (buf.length < 28 || buf.subarray(0, 4).toString('ascii') !== 'SDJ1') continue;
    const cachedVersionHash = buf.readUInt32LE(8 + 4);
    if (cachedVersionHash === hostVersionHash) {
      selectedPath = file;
      selectedBuf = buf;
      break;
    }
  }

  if (!selectedBuf || !selectedPath) {
    const available = fs.existsSync(binDir)
      ? fs.readdirSync(binDir).filter((f) => f.endsWith('.jsc')).join(', ')
      : 'none';
    throw new Error(
      '[${npmName}] No compatible binary (.jsc) for runtime ' +
        process.platform + '-' + process.arch + ' Node ' + process.version +
        ' (V8 ' + process.versions.v8 + ', hash 0x' + hostVersionHash.toString(16) + '). ' +
        'Available binaries: ' + available
    );
  }

  const charLength = selectedBuf.readUInt32LE(4);
  const cachedData = Buffer.from(selectedBuf.subarray(8));
  probe.copy(cachedData, 12, 12, 16);

  const dummySource = '"' + ' '.repeat(Math.max(0, charLength - 2)) + '"';
  const script = new vm.Script(dummySource, {
    filename: selectedPath,
    cachedData,
  });
  if (script.cachedDataRejected) {
    throw new Error('[${npmName}] V8 rejected binary bytecode: ' + path.basename(selectedPath));
  }

  const compiledWrapper = script.runInThisContext();
  const mod = { exports: {} };
  compiledWrapper.call(
    mod.exports,
    mod.exports,
    require,
    mod,
    selectedPath,
    path.dirname(selectedPath),
    process,
    Buffer,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval
  );
  return mod.exports;
}

module.exports = loadBytecodeModule();
`;
}
