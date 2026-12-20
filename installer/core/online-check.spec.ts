import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { runOnlineCheck } from './online-check';
import type { ProgressEvent } from './types';

test('系統檢查每做完一項都回報，順序與結果一致', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'online-check-'));
  const events: ProgressEvent[] = [];
  const result = await runOnlineCheck({
    installRoot: root,
    dockerBin: 'docker',
    only: ['host-firewall', 'mqtt'],
    onEvent: (e) => events.push(e),
  });
  for (const section of result.sections) {
    const reported = events.filter((e) => e.stage === section.id && e.item).map((e) => e.item);
    assert.deepEqual(reported, section.items);
  }
  assert.ok(events.some((e) => e.item));
  structuredClone(result); // 要能從工作執行緒傳回畫面
  fs.rmSync(root, { recursive: true, force: true });
});
