import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { pendingUpdaterUpdate, respawnArgs } from './self-update';
import type { ReleaseRepoIndex } from './types';

test('倉庫的更新器雜湊跟自己不同才要更新', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'self-update-'));
  const bin = path.join(dir, 'syncdrive-installer-linux-x64');
  fs.writeFileSync(bin, 'old build');
  const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
  const index = (s: string): ReleaseRepoIndex => ({
    format: 1, repoUrl: '', updatedAt: '', latestVersion: null, releases: [],
    updaters: { 'syncdrive-installer-linux-x64': { sha256: sha(s), bytes: s.length } },
  });
  assert.equal(pendingUpdaterUpdate(index('old build'), bin), null);
  assert.deepEqual(pendingUpdaterUpdate(index('new build'), bin), { file: 'syncdrive-installer-linux-x64', sha256: sha('new build') });
  assert.equal(pendingUpdaterUpdate({ ...index('new build'), updaters: undefined }, bin), null);
  assert.equal(pendingUpdaterUpdate(index('new build'), null), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('重新啟動沿用原本參數，埠與存取碼換成目前的', () => {
  assert.deepEqual(respawnArgs(['ui', '--no-open', '--port', '5300', '--key', 'old'], 5300, 'k1'), [
    'ui', '--no-open', '--port', '5300', '--key', 'k1',
  ]);
  assert.deepEqual(respawnArgs(['x.sdpkg'], 5300, 'k1'), ['x.sdpkg', '--port', '5300', '--key', 'k1']);
});
