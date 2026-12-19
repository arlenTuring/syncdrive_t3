'use strict';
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
      '[@syncdrive/runtime-security-media] No compatible binary (.jsc) for runtime ' +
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
    throw new Error('[@syncdrive/runtime-security-media] V8 rejected binary bytecode: ' + path.basename(selectedPath));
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
