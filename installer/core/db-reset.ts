import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { waitForServicesHealthy } from './backup-restore';
import { SIM_CONTAINER } from './simulator';
import type { ProgressEvent } from './types';

export interface DbResetResult {
  steps: string[];
  backupFile: string;
}

const run = (cmd: string, args: string[], cwd?: string, env?: NodeJS.ProcessEnv) =>
  spawnSync(cmd, args, { encoding: 'utf8', timeout: 600000, cwd, env: env ?? process.env });

const COMPRESSION_SQL = `DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM timescaledb_information.hypertables
    WHERE hypertable_name = 'telemetry_logs' AND NOT compression_enabled
  ) THEN
    ALTER TABLE telemetry_logs SET (timescaledb.compress, timescaledb.compress_segmentby = 'vehicle_code');
  END IF;
END $$;
SELECT remove_compression_policy('telemetry_logs', if_exists => true);
SELECT add_compression_policy('telemetry_logs', INTERVAL '1 day');
`;

function must(r: ReturnType<typeof run>, what: string): void {
  if (r.status !== 0) throw new Error(`${what}失敗：${(r.stderr || r.stdout || '').trim().slice(-400)}`);
}

/**
 * 清除資料庫：先備份，再把資料庫資料卷整個換新、重跑 Migration。
 * 程式、設定、帳密檔、憑證、錄影與已發布地圖檔都不動；系統管理員與廠商帳號由後端啟動時自動建回。
 */
export function resetDatabase(opts: {
  installRoot: string;
  dockerBin: string;
  onEvent?: (e: ProgressEvent) => void;
}): DbResetResult {
  if (process.platform !== 'linux') throw new Error('清除資料庫只能在 Linux 主機上執行');
  const { installRoot, dockerBin: docker } = opts;
  const total = 6;
  const steps: string[] = [];
  const emit = (stage: string, label: string, done: number) =>
    opts.onEvent?.({ type: 'progress', stage, label, done, total });
  const compose = ['compose', '-f', 'deploy/docker-compose.prod.yml', '--env-file', 'deploy/.env'];
  if (!fs.existsSync(path.join(installRoot, 'deploy', '.env'))) throw new Error('系統沒有安裝');

  emit('backup', '備份資料庫', 0);
  const ts = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  const backupDir = path.join(installRoot, 'backups', `${ts}-before-db-reset`);
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  must(
    run(docker, ['exec', 'syncdrive_postgres', 'sh', '-c', 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/before-reset.dump']),
    '備份資料庫',
  );
  const backupFile = path.join(backupDir, 'database.dump');
  must(run(docker, ['cp', 'syncdrive_postgres:/tmp/before-reset.dump', backupFile]), '取出備份檔');
  run(docker, ['exec', 'syncdrive_postgres', 'rm', '-f', '/tmp/before-reset.dump']);
  steps.push(`備份到 ${backupFile}`);

  emit('stop', '停止服務', 1);
  const simExists = run(docker, ['inspect', SIM_CONTAINER]).status === 0;
  run(docker, ['stop', 'syncdrive_web', 'syncdrive_backend', 'syncdrive_video_worker', ...(simExists ? [SIM_CONTAINER] : [])]);
  steps.push(simExists ? '停止網頁、後端、影像服務與模擬器' : '停止網頁、後端與影像服務');

  emit('wipe', '換新資料庫', 2);
  must(run(docker, ['rm', '-f', '-v', 'syncdrive_postgres']), '移除資料庫容器');
  must(run(docker, ['volume', 'rm', 'deploy_pgdata']), '刪除資料庫資料卷');
  must(run(docker, [...compose, 'up', '-d', '--no-build', 'postgres'], installRoot), '建立新資料庫');
  const until = Date.now() + 120000;
  // 新資料卷第一次啟動時 postgres 會先開一個只聽 socket 的暫時伺服器跑初始化，跑完關掉再重開；
  // 只問 socket 會在暫時伺服器時就以為好了，所以改問 TCP（只有正式伺服器才聽）
  while (run(docker, ['exec', 'syncdrive_postgres', 'sh', '-c', 'pg_isready -h 127.0.0.1 -p 5432 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q && psql -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT 1" >/dev/null 2>&1']).status !== 0) {
    if (Date.now() > until) throw new Error('新資料庫 120 秒內沒有就緒');
    spawnSync('sleep', ['2']);
  }
  steps.push('資料庫資料卷已換新');

  emit('migration', '資料庫 Migration', 3);
  // 跟全新安裝（deploy/bootstrap.sh 第 5 段）同一套順序：先建基礎資料表，再跑 Migration
  must(
    run(docker, [...compose, 'run', '--rm', '--no-deps', '--entrypoint', 'node', 'backend', '--no-flush-bytecode', 'dist/database/init-empty-schema.js'], installRoot),
    '建立基礎資料表',
  );
  for (const args of [[], ['--verify']]) {
    must(
      run(path.join(installRoot, 'deploy', 'migrate.sh'), args, installRoot, {
        ...process.env,
        DOCKER: docker,
        DB_CONTAINER: 'syncdrive_postgres',
      }),
      `migrate.sh ${args.join(' ')}`.trim(),
    );
  }
  steps.push('Migration 完成並驗證');
  // 運行紀錄的壓縮政策（同 bootstrap.sh 第 6 段）：新資料庫沒設的話運行歷史會很快塞滿磁碟
  const policy = spawnSync(
    docker,
    ['exec', '-i', 'syncdrive_postgres', 'sh', '-c', 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
    { encoding: 'utf8', timeout: 120000, input: COMPRESSION_SQL },
  );
  steps.push(policy.status === 0 ? '運行紀錄壓縮政策已設定（1 天後壓縮）' : '運行紀錄壓縮政策略過');

  emit('start', '啟動服務', 4);
  must(run(docker, [...compose, 'up', '-d', '--no-build'], installRoot), '啟動服務');
  waitForServicesHealthy({ installRoot, dockerBin: docker, timeoutSec: 240 });
  if (simExists) run(docker, ['start', SIM_CONTAINER]);
  steps.push('服務已就緒');

  emit('done', '完成', 5);
  return { steps, backupFile };
}
