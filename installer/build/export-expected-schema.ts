import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolveDockerBin } from '../core/docker-bin';
import { inspectSchemaInDockerPostgres } from '../core/schema-inspector';

interface CliOptions {
  output: string;
  pgImage?: string;
  appRoot?: string;
}

function parseArgs(argv: string[]): CliOptions {
  let output = '';
  let pgImage: string | undefined;
  let appRoot: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--output' && argv[i + 1]) {
      output = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--pg-image' && argv[i + 1]) {
      pgImage = argv[i + 1];
      i += 1;
    } else if (arg === '--app-root' && argv[i + 1]) {
      appRoot = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  if (!output) {
    throw new Error('用法：export-expected-schema.ts --output <schema/expected.json> [--pg-image <image>] [--app-root <dir>]');
  }
  return { output, pgImage, appRoot };
}

function resolvePostgresImage(dockerBin: string, repoRoot: string, explicit?: string): string {
  if (explicit) return explicit;
  const lockPath = path.join(repoRoot, 'deploy', 'images.lock');
  if (fs.existsSync(lockPath)) {
    const lines = fs.readFileSync(lockPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const parts = trimmed.split(/\s+/);
      if (parts[0] === 'postgres' && parts[1] && parts[2]) {
        try {
          execFileSync(dockerBin, ['image', 'inspect', `${parts[1]}@${parts[2]}`], { stdio: 'ignore' });
          return `${parts[1]}@${parts[2]}`;
        } catch {
          // Fallback below
        }
      }
    }
  }
  for (const candidate of [
    'syncdrive-offline/timescaledb:2.19.3-pg15',
    'timescale/timescaledb:2.19.3-pg15',
    'timescale/timescaledb:latest-pg15',
  ]) {
    try {
      execFileSync(dockerBin, ['image', 'inspect', candidate], { stdio: 'ignore' });
      return candidate;
    } catch {
      // keep trying
    }
  }
  return 'timescale/timescaledb:2.19.3-pg15';
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const dockerBin = resolveDockerBin();
  const repoRoot = path.resolve(__dirname, '..', '..');
  const pgImage = resolvePostgresImage(dockerBin, repoRoot, opts.pgImage);
  const containerName = `syncdrive_expected_schema_${process.pid}_${Date.now().toString(36)}`;
  const dbUser = 'syncdrive_user';
  const dbPassword = 'syncdrive_schema_tmp_pw';
  const dbName = 'syncdrive_t3';

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      execFileSync(dockerBin, ['rm', '-f', '-v', containerName], { stdio: 'ignore' });
    } catch {
      // ignore
    }
  };
  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(143);
  });

  try {
    console.log(`==> 啟動全新暫時資料庫容器 (${pgImage})...`);
    execFileSync(
      dockerBin,
      [
        'run',
        '-d',
        '--name',
        containerName,
        '-p',
        '127.0.0.1::5432',
        '-e',
        `POSTGRES_USER=${dbUser}`,
        '-e',
        `POSTGRES_PASSWORD=${dbPassword}`,
        '-e',
        `POSTGRES_DB=${dbName}`,
        pgImage,
      ],
      { stdio: 'ignore' },
    );

    // 等待 PostgreSQL 就緒
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        execFileSync(
          dockerBin,
          ['exec', containerName, 'pg_isready', '-h', '127.0.0.1', '-p', '5432', '-U', dbUser, '-d', dbName],
          { stdio: 'ignore' },
        );
        ready = true;
        break;
      } catch {
        sleepSync(1000);
      }
    }
    if (!ready) {
      throw new Error('暫時資料庫容器在 60 秒內未就緒');
    }

    const portRaw = execFileSync(dockerBin, ['port', containerName, '5432/tcp'], {
      encoding: 'utf8',
    }).trim();
    const portMatch = portRaw.match(/:(\d+)\s*$/m);
    if (!portMatch) {
      throw new Error(`無法解析暫時資料庫連接埠：${portRaw}`);
    }
    const hostPort = portMatch[1];

    // 1. 執行 init-empty-schema.ts（與正式全新安裝同一支程式）
    console.log(`==> 在暫時資料庫 (127.0.0.1:${hostPort}) 建立基礎資料表與 Hypertable...`);
    const tsNodeBin = path.join(repoRoot, 'backend', 'node_modules', '.bin', 'ts-node');
    const frontendTsxBin = path.join(repoRoot, 'frontend', 'node_modules', '.bin', 'tsx');
    const installerTsxBin = path.join(repoRoot, 'installer', 'node_modules', '.bin', 'tsx');
    const runner = fs.existsSync(tsNodeBin)
      ? tsNodeBin
      : fs.existsSync(frontendTsxBin)
        ? frontendTsxBin
        : installerTsxBin;
    execFileSync(
      runner,
      [path.join(repoRoot, 'backend', 'src', 'database', 'init-empty-schema.ts')],
      {
        cwd: path.join(repoRoot, 'backend'),
        stdio: 'inherit',
        env: {
          ...process.env,
          NODE_PATH: path.join(repoRoot, 'backend', 'node_modules'),
          DB_HOST: '127.0.0.1',
          DB_PORT: hostPort,
          DB_USER: dbUser,
          DB_PASSWORD: dbPassword,
          DB_NAME: dbName,
        },
      },
    );

    // 2. 執行 deploy/migrate.sh 與 --verify（與正式安裝完全相同路徑）
    console.log('==> 在暫時資料庫套用並驗證全部 Migration...');
    const migrateRoot = opts.appRoot ?? repoRoot;
    const migrateScript = path.join(migrateRoot, 'deploy', 'migrate.sh');
    execFileSync(migrateScript, [], {
      cwd: migrateRoot,
      stdio: 'inherit',
      env: {
        ...process.env,
        DOCKER: dockerBin,
        DB_CONTAINER: containerName,
      },
    });
    execFileSync(migrateScript, ['--verify'], {
      cwd: migrateRoot,
      stdio: 'inherit',
      env: {
        ...process.env,
        DOCKER: dockerBin,
        DB_CONTAINER: containerName,
      },
    });

    // 3. 匯出 public schema 為 schema/expected.json
    console.log('==> 匯出預期資料庫結構 schema/expected.json...');
    const expected = inspectSchemaInDockerPostgres({
      dockerBin,
      container: containerName,
      dbUser,
      dbName,
    });

    fs.mkdirSync(path.dirname(opts.output), { recursive: true });
    fs.writeFileSync(opts.output, JSON.stringify(expected, null, 2) + '\n', 'utf8');
    console.log(
      `  ✓ 已匯出 ${Object.keys(expected.tables).length} 張表、${Object.keys(expected.hypertables).length} 張 Hypertable、${expected.migrationLedger.length} 支 Migration 至 ${opts.output}`,
    );
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error('匯出 expected.json 失敗：', err);
  process.exit(1);
});
