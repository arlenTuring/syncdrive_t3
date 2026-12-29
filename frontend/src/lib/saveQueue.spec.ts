import { describe, expect, it } from 'vitest';
import { createSaveQueue } from './saveQueue';

/** 模擬後端：版本號不是最新就拒絕 */
function backend() {
  let revision = 0;
  return async (expected: number, ms: number) => {
    if (expected !== revision) throw new Error('STALE_REVISION');
    revision += 1;
    await new Promise((resolve) => setTimeout(resolve, ms));
    return revision;
  };
}

describe('createSaveQueue', () => {
  it('前一次還沒回來就再存：後一次帶到的是新版本號，不會被當成別人改過', async () => {
    const save = backend();
    const enqueue = createSaveQueue();
    let revision = 0;
    const persist = () => enqueue(async () => {
      revision = await save(revision, 10);
      return revision;
    });
    await expect(Promise.all([persist(), persist(), persist()])).resolves.toEqual([1, 2, 3]);
  });

  it('前一次失敗：錯誤回給前一次，後面的照常執行', async () => {
    const enqueue = createSaveQueue();
    const failed = enqueue(async () => { throw new Error('斷線'); });
    const next = enqueue(async () => 'ok');
    await expect(failed).rejects.toThrow('斷線');
    await expect(next).resolves.toBe('ok');
  });
});
