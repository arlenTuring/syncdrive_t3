import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fetchRepoFile } from './release-repo';
import type { ReleaseRepoIndex } from './types';

/**
 * 正在跑的更新器執行檔；用 tsx／node 開發時不是打包好的執行檔，就不自動更新。
 * Linux 版是外殼：把 node 解到暫存目錄再執行，process.execPath 是暫存的 node，外殼路徑放在環境變數。
 */
export function runningUpdaterBinary(): string | null {
  const bin = process.env.SYNCDRIVE_SEA_WRAPPER_PATH || process.execPath;
  return path.basename(bin).startsWith('syncdrive-installer-') ? bin : null;
}

function sha256File(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/** 倉庫 latest/ 有跟自己不同的更新器時回傳它的檔名與雜湊 */
export function pendingUpdaterUpdate(
  index: ReleaseRepoIndex | null,
  bin = runningUpdaterBinary(),
): { file: string; sha256: string } | null {
  if (!bin || !index?.updaters) return null;
  const file = path.basename(bin);
  const want = index.updaters[file];
  if (!want || want.sha256 === sha256File(bin)) return null;
  return { file, sha256: want.sha256 };
}

/** 下載新版、確認雜湊後換掉自己的執行檔；執行中的程式不受影響，重新啟動才換新 */
export async function downloadUpdater(update: { file: string; sha256: string }): Promise<void> {
  const bin = runningUpdaterBinary();
  if (!bin) throw new Error('目前不是打包好的更新器，不能自動更新');
  const buf = await fetchRepoFile(`latest/${update.file}`, 512 * 1024 * 1024);
  const got = crypto.createHash('sha256').update(buf).digest('hex');
  if (got !== update.sha256) throw new Error('下載的更新器雜湊不符，沒有更新');
  const tmp = `${bin}.new`;
  fs.writeFileSync(tmp, buf, { mode: 0o755 });
  fs.renameSync(tmp, bin);
}

/** 用同樣的參數重新啟動自己（同埠、同存取碼）；登入密碼經環境變數帶過去，不用重新登入，也不會再開一次瀏覽器 */
export function respawnArgs(argv: string[], port: number, accessKey: string): string[] {
  const keep = argv.filter((a, i) => !['--key', '--port'].includes(a) && !['--key', '--port'].includes(argv[i - 1]));
  return [...keep, '--port', String(port), '--key', accessKey];
}

export function respawnUpdater(accessKey: string, port: number, sessionPassword: string): void {
  const bin = runningUpdaterBinary() ?? process.execPath;
  const child = spawn(bin, respawnArgs(process.argv.slice(2), port, accessKey), {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, SYNCDRIVE_RESUME_PASSWORD: sessionPassword },
  });
  child.unref();
}
