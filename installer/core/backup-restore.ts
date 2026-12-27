import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolveDockerBin } from './docker-bin';
import { readEnvMap, upsertEnvValues } from './env-file';
import type { UpdaterLogger } from './logger';

export interface BackupMetadata {
  kind: 'pre-update';
  createdAt: string;
  previousVersion: string | null;
  previousImageTag: string;
  targetVersion: string;
}

function formatBackupTimestamp(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function parseHealthcheckCounts(output: string): { passed: number; failed: number } {
  const clean = output.replace(/\x1b\[[0-9;]*m/g, '');
  const match = clean.match(/通過\s*(\d+)\s*項，失敗\s*(\d+)\s*項/);
  if (match) {
    return {
      passed: Number.parseInt(match[1], 10),
      failed: Number.parseInt(match[2], 10),
    };
  }
  const ticks = (clean.match(/✓/g) ?? []).length;
  const crosses = (clean.match(/✗/g) ?? []).length;
  return { passed: ticks, failed: crosses };
}

export function runHealthcheckWithWarmupRetry(args: {
  installRoot: string;
  logger: UpdaterLogger;
  cmdLabel?: string;
  maxAttempts?: number;
}): { status: number; output: string; passed: number; failed: number } {
  const maxAttempts = args.maxAttempts ?? 3;
  const scriptPath = path.join(args.installRoot, 'deploy', 'healthcheck.sh');
  let last = { status: 1, output: '', passed: 0, failed: 1 };

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const hc = spawnSync(scriptPath, [], {
      cwd: args.installRoot,
      encoding: 'utf8',
    });
    const output = (hc.stdout ?? '') + (hc.stderr ?? '');
    const counts = parseHealthcheckCounts(output);
    last = {
      status: hc.status ?? 1,
      output,
      passed: counts.passed,
      failed: counts.failed,
    };
    args.logger.recordCommand(
      `${args.cmdLabel ?? './deploy/healthcheck.sh'}${attempt > 1 ? ` (retry ${attempt}/${maxAttempts})` : ''}`,
      last.status,
      output,
    );
    if (last.status === 0 && last.failed === 0) {
      return last;
    }
    if (attempt < maxAttempts) {
      sleepSync(5000);
    }
  }
  return last;
}

const SNAPSHOT_SUBDIRS = ['deploy', 'mosquitto', 'document', 'backend'] as const;

export function waitForServicesHealthy(args: {
  installRoot: string;
  dockerBin?: string;
  timeoutSec?: number;
  logger?: UpdaterLogger;
}): void {
  const docker = resolveDockerBin(args.dockerBin);
  const timeoutMs = (args.timeoutSec ?? 180) * 1000;
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    const inspectStatus = (name: string): string => {
      const r = spawnSync(
        docker,
        [
          'inspect',
          '-f',
          '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}',
          name,
        ],
        { encoding: 'utf8' },
      );
      return r.status === 0 ? r.stdout.trim() : 'missing';
    };

    const backendStatus = inspectStatus('syncdrive_backend');
    const webStatus = inspectStatus('syncdrive_web');
    const mosqStatus = inspectStatus('syncdrive_mosquitto');
    const mtxStatus = inspectStatus('syncdrive_mediamtx');
    const workerStatus = inspectStatus('syncdrive_video_worker');

    const auxReady =
      (mosqStatus === 'healthy' || mosqStatus === 'running') &&
      (mtxStatus === 'healthy' || mtxStatus === 'running' || mtxStatus === 'missing') &&
      (workerStatus === 'healthy' || workerStatus === 'running' || workerStatus === 'missing');

    if (backendStatus === 'healthy' && webStatus === 'healthy' && auxReady) {
      const ping = spawnSync(
        'curl',
        ['-fsS', '--connect-timeout', '3', '--max-time', '5', 'http://127.0.0.1/syncdrive-api/datasource/ping'],
        { encoding: 'utf8' },
      );
      if (ping.status === 0) {
        return;
      }
    }
    sleepSync(2000);
  }

  throw new Error('等待系統服務就緒逾時（syncdrive_backend / syncdrive_web 未達 healthy）');
}

export function createPreUpdateBackup(args: {
  installRoot: string;
  previousVersion: string | null;
  newVersion: string;
  dockerBin?: string;
  logger: UpdaterLogger;
}): string {
  const docker = resolveDockerBin(args.dockerBin);
  const ts = formatBackupTimestamp();
  const backupDir = path.join(args.installRoot, 'backups', `${ts}-before-${args.newVersion}`);
  try {
    writePreUpdateBackup(args, docker, backupDir);
  } catch (err) {
    // 不留半套備份：sync.sh rollback 會直接拿最新一份來還原
    fs.rmSync(backupDir, { recursive: true, force: true });
    throw err;
  }
  return backupDir;
}

function writePreUpdateBackup(
  args: { installRoot: string; previousVersion: string | null; newVersion: string; logger: UpdaterLogger },
  docker: string,
  backupDir: string,
): void {
  const appSnapDir = path.join(backupDir, 'app-snapshot');
  fs.mkdirSync(appSnapDir, { recursive: true });

  const envPath = path.join(args.installRoot, 'deploy', '.env');
  const envMap = readEnvMap(envPath);
  const previousImageTag = envMap.get('IMAGE_TAG') || (args.previousVersion ? `v${args.previousVersion}` : 'latest');

  // 1. 完整備份部署檔、.env、憑證、MQTT 帳密與 Migration
  for (const sub of SNAPSHOT_SUBDIRS) {
    const src = path.join(args.installRoot, sub);
    if (fs.existsSync(src)) {
      execFileSync('cp', ['-a', src, path.join(appSnapDir, sub)]);
    }
  }
  for (const rootFile of ['.dockerignore', 'README.md']) {
    const src = path.join(args.installRoot, rootFile);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(appSnapDir, rootFile));
    }
  }

  // 2. 資料庫完整備份（pg_dump -Fc）
  args.logger.info(`執行 pg_dump -Fc 備份資料庫至 ${backupDir}/database.dump`);
  execFileSync(
    docker,
    [
      'exec',
      'syncdrive_postgres',
      'sh',
      '-c',
      'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/syncdrive-preupdate.dump && pg_restore --list /tmp/syncdrive-preupdate.dump >/dev/null',
    ],
    { stdio: 'pipe' },
  );
  execFileSync(docker, ['cp', 'syncdrive_postgres:/tmp/syncdrive-preupdate.dump', path.join(backupDir, 'database.dump')], {
    stdio: 'pipe',
  });
  spawnSync(docker, ['exec', 'syncdrive_postgres', 'rm', '-f', '/tmp/syncdrive-preupdate.dump']);

  // 3. 已發布地圖與媒體索引快照
  const backendExists =
    spawnSync(docker, ['inspect', 'syncdrive_backend'], { stdio: 'ignore' }).status === 0;
  if (backendExists) {
    const mapsBackupDir = path.join(backupDir, 'published-maps');
    fs.mkdirSync(mapsBackupDir, { recursive: true });
    spawnSync(docker, ['cp', 'syncdrive_backend:/app/data/published-maps/.', mapsBackupDir], {
      stdio: 'ignore',
    });
  }

  const mediaIdxRes = spawnSync(
    docker,
    [
      'exec',
      'syncdrive_postgres',
      'sh',
      '-c',
      'psql -X -q -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT COALESCE(jsonb_agg(t), \'[]\'::jsonb)::text FROM (SELECT media_id, kind, name, body->\'file\' AS file FROM public.media_library_items ORDER BY media_id) t;"',
    ],
    { encoding: 'utf8' },
  );
  if (mediaIdxRes.status === 0 && mediaIdxRes.stdout.trim()) {
    fs.writeFileSync(path.join(backupDir, 'media-index.json'), mediaIdxRes.stdout.trim() + '\n', 'utf8');
  }

  const meta: BackupMetadata = {
    kind: 'pre-update',
    createdAt: new Date().toISOString(),
    previousVersion: args.previousVersion,
    previousImageTag,
    targetVersion: args.newVersion,
  };
  fs.writeFileSync(path.join(backupDir, 'backup-meta.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');

  try {
    fs.chmodSync(backupDir, 0o700);
  } catch {
    // ignore
  }
}

/**
 * §9：備份只保留最近 5 份，超過時刪最舊的。
 */
export function pruneOldBackups(installRoot: string, maxKeep = 5, logger?: UpdaterLogger): void {
  const backupsRoot = path.join(installRoot, 'backups');
  if (!fs.existsSync(backupsRoot)) return;

  const dirs = fs
    .readdirSync(backupsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.includes('-before-'))
    .map((d) => {
      const fullPath = path.join(backupsRoot, d.name);
      const st = fs.statSync(fullPath);
      return { name: d.name, fullPath, mtimeMs: st.mtimeMs };
    })
    .sort((a, b) => b.name.localeCompare(a.name) || b.mtimeMs - a.mtimeMs);

  if (dirs.length <= maxKeep) return;
  for (const old of dirs.slice(maxKeep)) {
    logger?.info(`清理超過保留上限 (${maxKeep}) 之舊備份：${old.fullPath}`);
    fs.rmSync(old.fullPath, { recursive: true, force: true });
  }
}

export function restoreAppSnapshotFiles(backupDir: string, installRoot: string, logger: UpdaterLogger): BackupMetadata {
  const metaPath = path.join(backupDir, 'backup-meta.json');
  if (!fs.existsSync(metaPath)) {
    throw new Error(`備份資料夾缺少 backup-meta.json：${backupDir}`);
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as BackupMetadata;
  const appSnapDir = path.join(backupDir, 'app-snapshot');
  if (!fs.existsSync(appSnapDir)) {
    throw new Error(`備份資料夾缺少 app-snapshot：${backupDir}`);
  }

  logger.info(`還原部署檔快照自 ${appSnapDir} -> ${installRoot}`);
  for (const sub of SNAPSHOT_SUBDIRS) {
    const dst = path.join(installRoot, sub);
    const src = path.join(appSnapDir, sub);
    if (sub === 'mosquitto') {
      // 保留既有目錄 inode，避免執行中的 syncdrive_mosquitto 容器 bind mount 指向已刪除的舊目錄 inode
      if (fs.existsSync(src)) {
        fs.mkdirSync(dst, { recursive: true });
        execFileSync('cp', ['-af', `${src}/.`, `${dst}/`]);
      }
      continue;
    }
    fs.rmSync(dst, { recursive: true, force: true });
    if (fs.existsSync(src)) {
      execFileSync('cp', ['-a', src, dst]);
    }
  }

  const envPath = path.join(installRoot, 'deploy', '.env');
  if (fs.existsSync(envPath)) {
    upsertEnvValues(envPath, {
      IMAGE_TAG: meta.previousImageTag,
      DB_SYNCHRONIZE: 'false',
    });
  }
  if (meta.previousVersion) {
    const verFile = path.join(installRoot, 'updater', 'current-version');
    fs.mkdirSync(path.dirname(verFile), { recursive: true });
    fs.writeFileSync(verFile, `${meta.previousVersion}\n`, 'utf8');
  }
  return meta;
}

/**
 * 完整還原（供步驟四失敗自動復原與 §9 命令列 `syncdrive-installer restore <備份資料夾>` 共用）
 */
export function restoreFromBackup(args: {
  backupDir: string;
  installRoot: string;
  restoreDb: boolean;
  dockerBin?: string;
  logger: UpdaterLogger;
}): BackupMetadata {
  const docker = resolveDockerBin(args.dockerBin);
  const dumpPath = path.join(args.backupDir, 'database.dump');
  if (args.restoreDb && !fs.existsSync(dumpPath)) {
    throw new Error(`備份資料夾缺少 database.dump：${dumpPath}`);
  }

  // 1. 先停上層服務（保持資料庫執行）
  args.logger.info('停止應用容器以執行版本與資料庫還原...');
  spawnSync(docker, ['stop', 'syncdrive_web', 'syncdrive_backend', 'syncdrive_video_worker'], {
    stdio: 'ignore',
  });

  // 2. 還原部署檔與 IMAGE_TAG
  const meta = restoreAppSnapshotFiles(args.backupDir, args.installRoot, args.logger);

  // 3. 確保 postgres 正在執行並還原資料庫
  execFileSync(
    docker,
    ['compose', '-f', 'deploy/docker-compose.prod.yml', '--env-file', 'deploy/.env', 'up', '-d', '--no-build', 'postgres'],
    { cwd: args.installRoot, stdio: 'pipe' },
  );
  for (let i = 0; i < 30; i += 1) {
    const r = spawnSync(docker, ['exec', 'syncdrive_postgres', 'pg_isready', '-h', '127.0.0.1', '-p', '5432', '-q']);
    if (r.status === 0) break;
    sleepSync(1000);
  }

  if (args.restoreDb) {
    args.logger.info(`由 ${dumpPath} 還原 TimescaleDB 資料庫...`);
    execFileSync(docker, ['cp', dumpPath, 'syncdrive_postgres:/tmp/syncdrive-restore.dump'], {
      stdio: 'pipe',
    });
    const restoreScript = `
      set -eu
      pg_restore --list /tmp/syncdrive-restore.dump >/dev/null
      psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -c \
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$POSTGRES_DB' AND pid <> pg_backend_pid();" >/dev/null
      dropdb -U "$POSTGRES_USER" --if-exists "$POSTGRES_DB"
      createdb -U "$POSTGRES_USER" "$POSTGRES_DB"
      psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
        -c "CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;" \
        -c "SELECT timescaledb_pre_restore();"
      pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges --exit-on-error /tmp/syncdrive-restore.dump
      psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
        -c "SELECT timescaledb_post_restore();"
      rm -f /tmp/syncdrive-restore.dump
    `;
    execFileSync(docker, ['exec', 'syncdrive_postgres', 'sh', '-c', restoreScript], {
      stdio: 'pipe',
    });
  }

  // 4. 重新啟動舊版全套服務並等待健康檢查
  args.logger.info(`啟動舊版服務 (${meta.previousImageTag})...`);
  execFileSync(
    docker,
    ['compose', '-f', 'deploy/docker-compose.prod.yml', '--env-file', 'deploy/.env', 'up', '-d', '--no-build'],
    {
      cwd: args.installRoot,
      stdio: 'pipe',
      env: { ...process.env, IMAGE_TAG: meta.previousImageTag, DB_SYNCHRONIZE: 'false' },
    },
  );

  waitForServicesHealthy({
    installRoot: args.installRoot,
    dockerBin: docker,
    timeoutSec: 180,
    logger: args.logger,
  });

  // 5. 還原已發布地圖快照（若有）
  const mapsBackupDir = path.join(args.backupDir, 'published-maps');
  if (fs.existsSync(mapsBackupDir) && fs.readdirSync(mapsBackupDir).length > 0) {
    spawnSync(
      docker,
      ['exec', '-u', '0', 'syncdrive_backend', 'mkdir', '-p', '/app/data/published-maps'],
      { stdio: 'ignore' },
    );
    spawnSync(
      docker,
      ['cp', `${mapsBackupDir}/.`, 'syncdrive_backend:/app/data/published-maps/'],
      { stdio: 'ignore' },
    );
    spawnSync(
      docker,
      ['exec', '-u', '0', 'syncdrive_backend', 'chown', '-R', '1000:1000', '/app/data'],
      { stdio: 'ignore' },
    );
  }

  const hc = runHealthcheckWithWarmupRetry({
    installRoot: args.installRoot,
    logger: args.logger,
    cmdLabel: './deploy/healthcheck.sh (restore)',
  });
  if (hc.status !== 0 || hc.failed > 0) {
    throw new Error(`舊版服務啟動後驗收未通過（通過 ${hc.passed} 項，失敗 ${hc.failed} 項）`);
  }

  return meta;
}
