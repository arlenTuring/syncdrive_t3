import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolveSyncTablesConfig, serializeKeyObject } from './data-diff';
import { resolveDockerBin } from './docker-bin';
import { readEnvMap } from './env-file';
import { computeQuickSyncDiffCounts } from './release-repo';
import { compareExpectedAndActualSchema } from './schema-compare';
import { inspectSchemaInDockerPostgres } from './schema-inspector';
import { querySyncTableRowsInDockerPostgres } from './sync-data-export';
import type {
  BundleImageEntry,
  BundleMigrationEntry,
  BundleSummary,
  ProgressEvent,
  ReleaseMetadata,
  SchemaDiscrepancy,
  SchemaExpected,
  TargetState,
} from './types';

export const INSTALL_INCOMPLETE_MARKER = 'install-incomplete';

export interface SystemDiffSummary {
  installed: boolean;
  currentVersion: string | null;
  nextVersion: string;
  isDowngrade: boolean;
  currentBackendImageId: string | null;
  nextBackendImageId: string | null;
  currentWebImageId: string | null;
  nextWebImageId: string | null;
  pendingMigrations: BundleMigrationEntry[];
  appliedMigrationCount?: number;
  totalMigrationCount?: number;
  currentTableCount?: number;
  expectedTableCount?: number;
  blockingSchemaDiffCount?: number;
  extraSchemaCount?: number;
  currentTableRowCounts?: Record<string, number>;
  bundleTableRowCounts?: Record<string, number>;
  syncDataAddedCount?: number;
  syncDataUpdatedCount?: number;
  syncDataIdenticalCount?: number;
  preUpdateSchemaDiffCount: number;
  preUpdateSchemaItems: SchemaDiscrepancy[];
  diskAvailableBytes: number;
  diskRequiredBytes: number;
  diskInsufficient: boolean;
  diskLowWarning: boolean;
  activeVehicles: string[];
  canProceed: boolean;
}

export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const clean = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na < nb) return -1;
    if (na > nb) return 1;
  }
  return 0;
}

function findNearestExistingDir(targetPath: string): string {
  let curr = path.resolve(targetPath);
  while (!fs.existsSync(curr)) {
    const parent = path.dirname(curr);
    if (parent === curr) return '/';
    curr = parent;
  }
  return curr;
}

function isContainerRunning(docker: string, containerName: string): boolean {
  try {
    const out = execFileSync(
      docker,
      ['inspect', '-f', '{{.State.Running}}', containerName],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    return out === 'true';
  } catch {
    return false;
  }
}

function inspectImageId(docker: string, refOrContainer: string, isContainer: boolean): string | null {
  try {
    const fmt = isContainer ? '{{.Image}}' : '{{.Id}}';
    const args = isContainer
      ? ['inspect', '-f', fmt, refOrContainer]
      : ['image', 'inspect', '-f', fmt, refOrContainer];
    const out = execFileSync(docker, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out || null;
  } catch {
    return null;
  }
}

function detectOsInfo(): string {
  try {
    if (fs.existsSync('/etc/os-release')) {
      const raw = fs.readFileSync('/etc/os-release', 'utf8');
      const m = raw.match(/^PRETTY_NAME="?([^"\n]+)"?/m);
      if (m?.[1]) return `${m[1].trim()} (${process.arch})`;
    }
  } catch {
    // ignore
  }
  if (process.platform === 'darwin') {
    return `macOS (${process.arch})`;
  }
  return `${process.platform} (${process.arch})`;
}

function isDockerAvailable(docker: string): boolean {
  try {
    execFileSync(docker, ['--version'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return true;
  } catch {
    return false;
  }
}

export function analyzeLocalSystem(opts: {
  installRoot?: string;
  bundleBytes?: number;
  dockerBin?: string;
  onEvent?: (e: ProgressEvent) => void;
}): TargetState {
  const installRoot = opts.installRoot ?? process.env.SYNCDRIVE_INSTALL_DIR ?? '/opt/syncdrive_t3';
  const docker = resolveDockerBin(opts.dockerBin);
  const dockerInstalled = isDockerAvailable(docker);
  const osInfo = detectOsInfo();
  const osHostname = (() => {
    try {
      return execFileSync('hostname', [], { encoding: 'utf8' }).trim();
    } catch {
      return 'localhost';
    }
  })();

  const emit = (stage: string, label: string, done: number, total: number, detail?: string) => {
    opts.onEvent?.({ type: 'progress', stage, label, done, total, detail });
  };

  // 1. 讀取系統版本
  emit('version', '讀取系統版本', 1, 6, installRoot);
  const envPath = path.join(installRoot, 'deploy', '.env');
  const envExists = fs.existsSync(envPath);
  const isCustomRoot =
    Boolean(opts.installRoot && opts.installRoot !== '/opt/syncdrive_t3') ||
    Boolean(
      process.env.SYNCDRIVE_INSTALL_DIR &&
        process.env.SYNCDRIVE_INSTALL_DIR !== '/opt/syncdrive_t3',
    );
  const pgContainerRunning = dockerInstalled && isContainerRunning(docker, 'syncdrive_postgres');
  // 全新安裝一開始寫下這個標記、全部完成才刪：還在就是上次中途斷掉，要重跑補做
  const incompleteInstall = fs.existsSync(path.join(installRoot, 'updater', INSTALL_INCOMPLETE_MARKER));
  const installed = !incompleteInstall && (envExists || (!isCustomRoot && pgContainerRunning));
  let appVersion: string | null = null;
  let imageTag = 'latest';
  // sync.sh 部署的主機 IMAGE_TAG 是 sync-<git 編號>，版本號要從主機上的原始碼讀
  const readSourceVersion = (): string | null => {
    for (const candidate of [
      path.join(installRoot, 'frontend', 'src', 'config', 'appVersion.ts'),
      path.resolve(process.cwd(), 'frontend/src/config/appVersion.ts'),
      path.resolve(process.cwd(), '../frontend/src/config/appVersion.ts'),
    ]) {
      if (!fs.existsSync(candidate)) continue;
      const m = fs.readFileSync(candidate, 'utf8').match(/APP_VERSION\s*=\s*'([^']+)'/);
      if (m?.[1]) return m[1].trim();
    }
    return null;
  };

  if (envExists) {
    const envMap = readEnvMap(envPath);
    imageTag = envMap.get('IMAGE_TAG') || 'latest';
    if (/^v?\d+\.\d+\.\d+/.test(imageTag)) {
      appVersion = imageTag.replace(/^v/i, '');
    } else if (fs.existsSync(path.join(installRoot, 'updater', 'current-version'))) {
      appVersion = fs
        .readFileSync(path.join(installRoot, 'updater', 'current-version'), 'utf8')
        .trim();
    } else {
      appVersion = readSourceVersion();
    }
  } else if (installed) {
    appVersion = readSourceVersion();
    if (appVersion) imageTag = `v${appVersion}`;
  }

  // 2. 讀取映像
  emit('images', '讀取映像', 2, 6);
  let backendImageId: string | null = null;
  let webImageId: string | null = null;
  if (installed && dockerInstalled) {
    backendImageId =
      inspectImageId(docker, 'syncdrive_backend', true) ??
      inspectImageId(docker, `syncdrive-backend:${imageTag}`, false) ??
      (!envExists ? 'local-service' : null);
    webImageId =
      inspectImageId(docker, 'syncdrive_web', true) ??
      inspectImageId(docker, `syncdrive-web:${imageTag}`, false) ??
      (!envExists ? 'local-service' : null);
  }

  // 3. 讀取 Migration 紀錄 & 4. 讀取資料庫結構
  const pgRunning = installed && pgContainerRunning;
  emit('migrations', '讀取 Migration 紀錄', 3, 6);
  let schema: SchemaExpected | null = null;
  let appliedMigrations: BundleMigrationEntry[] = [];
  let tableRowCounts: Record<string, number> = {};
  const syncRowDigests: Record<
    string,
    Array<{ keyStr: string; hash: string; updatedAt: string | null }>
  > = {};

  emit('schema', '讀取資料庫結構', 4, 6);
  if (pgRunning) {
    schema = inspectSchemaInDockerPostgres({
      dockerBin: docker,
      container: 'syncdrive_postgres',
    });
    appliedMigrations = schema.migrationLedger;

    try {
      const countSql = `
        SELECT jsonb_build_object(
          'operation_shifts', COALESCE((SELECT count(*) FROM public.operation_shifts), 0),
          'maps', COALESCE((SELECT count(*) FROM public.maps), 0),
          'time_templates', COALESCE((SELECT count(*) FROM public.time_templates), 0),
          'maintenance_tasks', COALESCE((SELECT count(*) FROM public.maintenance_tasks), 0),
          'operation_routes', COALESCE((SELECT count(*) FROM public.operation_routes), 0),
          'facility_slots', COALESCE((SELECT count(*) FROM public.facility_slots), 0),
          'vehicles', COALESCE((SELECT count(*) FROM public.vehicles WHERE is_active = true), 0),
          'vehicle_definitions', COALESCE((SELECT count(*) FROM public.vehicle_definitions), 0),
          'media_library_items', COALESCE((SELECT count(*) FROM public.media_library_items), 0),
          'dashboard_planes', COALESCE((SELECT count(*) FROM public.dashboard_planes), 0),
          'system_settings', COALESCE((SELECT count(*) FROM public.system_settings WHERE setting_key LIKE 'system.%'), 0)
        )::text;
      `;
      const rawCounts = execFileSync(
        docker,
        [
          'exec',
          '-i',
          'syncdrive_postgres',
          'sh',
          '-c',
          'psql -X -q -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
        ],
        { input: countSql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] },
      ).trim();
      if (rawCounts) {
        tableRowCounts = JSON.parse(rawCounts) as Record<string, number>;
      }
    } catch {
      tableRowCounts = {};
    }

    try {
      const syncConfig = resolveSyncTablesConfig(installRoot);
      for (const cat of syncConfig.categories) {
        for (const tc of cat.tables) {
          if (tc.parentTable) continue;
          const rows = querySyncTableRowsInDockerPostgres({
            dockerBin: docker,
            container: 'syncdrive_postgres',
            tableConfig: tc,
          });
          syncRowDigests[tc.table] = rows.map((r) => {
            const cols = Object.keys(r.key).sort();
            return {
              keyStr: serializeKeyObject(cols, r.key),
              hash: r.hash,
              updatedAt: r.updatedAt,
            };
          });
        }
      }
    } catch {
      // ignore if sync-tables config is not available
    }
  }

  // 5. 檢查磁碟空間
  emit('disk', '檢查磁碟空間', 5, 6);
  const probeDir = findNearestExistingDir(installRoot);
  const statfs = fs.statfsSync(probeDir);
  const diskAvailableBytes = Number(statfs.bavail) * Number(statfs.bsize);

  const minNineGiB = 9 * 1024 * 1024 * 1024;
  let dbSizeBytes = 0;
  if (pgRunning) {
    try {
      const rawSize = execFileSync(
        docker,
        [
          'exec',
          'syncdrive_postgres',
          'sh',
          '-c',
          'psql -X -q -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT pg_database_size(current_database())"',
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
      ).trim();
      dbSizeBytes = Number.parseInt(rawSize, 10) || 0;
    } catch {
      dbSizeBytes = 0;
    }
  }
  const bundleEstimate = opts.bundleBytes ?? 2 * 1024 * 1024 * 1024;
  const diskRequiredBytes = Math.max(
    minNineGiB,
    Math.round(dbSizeBytes * 0.4 + bundleEstimate * 1.5 + 2 * 1024 * 1024 * 1024),
  );

  // 6. 檢查車輛運行狀態
  emit('vehicles', '檢查車輛運行狀態', 6, 6);
  const activeVehiclesSet = new Set<string>();
  if (pgRunning) {
    try {
      const sql = `
        SELECT DISTINCT vehicle_code
        FROM (
          SELECT vehicle_code
          FROM public.operation_orders
          WHERE status::text = 'PROCESSING'
            AND vehicle_code IS NOT NULL
            AND vehicle_code <> ''
          UNION
          SELECT vehicle_code
          FROM public.vehicle_monitor_demo
          WHERE telemetry_received_at IS NOT NULL
            AND telemetry_received_at > (EXTRACT(EPOCH FROM NOW()) * 1000 - 15000)
            AND vehicle_code IS NOT NULL
            AND vehicle_code <> ''
        ) active
        ORDER BY vehicle_code;
      `;
      const rawVehicles = execFileSync(
        docker,
        [
          'exec',
          '-i',
          'syncdrive_postgres',
          'sh',
          '-c',
          'psql -X -q -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
        ],
        { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] },
      ).trim();
      for (const line of rawVehicles.split('\n')) {
        const v = line.trim();
        if (v) activeVehiclesSet.add(v);
      }
    } catch {
      // ignore if tables do not exist yet
    }
  }

  return {
    installed,
    ...(incompleteInstall ? { incompleteInstall } : {}),
    hostname: osHostname,
    installRoot,
    osInfo,
    dockerInstalled,
    appVersion,
    backendImageId,
    webImageId,
    appliedMigrations,
    schema,
    diskAvailableBytes,
    diskRequiredBytes,
    activeVehicles: Array.from(activeVehiclesSet).sort(),
    tableRowCounts,
    syncRowDigests,
  };
}

export function computeSystemDiff(
  bundle: BundleSummary,
  target: TargetState,
  releaseMeta?: ReleaseMetadata | null,
): SystemDiffSummary {
  const nextBackendImage = bundle.manifest.images.find((i) => i.ref.startsWith('syncdrive-backend:'));
  const nextWebImage = bundle.manifest.images.find((i) => i.ref.startsWith('syncdrive-web:'));
  // 同一個映像在不同 Docker 儲存方式下編號不同：對得上 manifestDigest 就換成更新包的編號來比
  const asBundleId = (current: string | null, next?: BundleImageEntry): string | null =>
    current && current === next?.manifestDigest ? next.id : current;

  const isDowngrade =
    target.installed &&
    target.appVersion !== null &&
    compareSemver(bundle.manifest.appVersion, target.appVersion) < 0;

  const appliedIds = new Set(target.appliedMigrations.map((m) => m.id));
  const pendingMigrations = target.installed
    ? bundle.manifest.migrations.filter((m) => !appliedIds.has(m.id))
    : bundle.manifest.migrations;

  let preUpdateSchemaItems: SchemaDiscrepancy[] = [];
  let blockingSchemaDiffCount = 0;
  let extraSchemaCount = 0;
  if (target.installed && target.schema) {
    const schemaDiff = compareExpectedAndActualSchema(bundle.schema, target.schema);
    // 預檢清單優先顯示缺少或不同的結構項目（不把目標自訂備份表當成錯誤混在最前面）
    preUpdateSchemaItems = schemaDiff.items.filter((it) => it.kind !== 'extra');
    blockingSchemaDiffCount = preUpdateSchemaItems.length;
    extraSchemaCount = schemaDiff.summary.extra;
  }

  const expectedTableNames = Object.keys(bundle.schema?.tables ?? {});
  const currentTableNames = Object.keys(target.schema?.tables ?? {});
  const expectedSet = new Set(expectedTableNames);
  const matchedCoreTableCount = currentTableNames.filter((t) => expectedSet.has(t)).length;

  const quickSync = computeQuickSyncDiffCounts(releaseMeta, target);

  const diskInsufficient = target.diskAvailableBytes < target.diskRequiredBytes;
  const tenGiB = 10 * 1024 * 1024 * 1024;
  const diskLowWarning = target.diskAvailableBytes < tenGiB;

  return {
    installed: target.installed,
    currentVersion: target.appVersion,
    nextVersion: bundle.manifest.appVersion,
    isDowngrade,
    currentBackendImageId: asBundleId(target.backendImageId, nextBackendImage),
    nextBackendImageId: nextBackendImage?.id ?? null,
    currentWebImageId: asBundleId(target.webImageId, nextWebImage),
    nextWebImageId: nextWebImage?.id ?? null,
    pendingMigrations,
    appliedMigrationCount: target.appliedMigrations.length,
    totalMigrationCount: bundle.manifest.migrations.length,
    currentTableCount: matchedCoreTableCount,
    expectedTableCount: expectedTableNames.length,
    blockingSchemaDiffCount,
    extraSchemaCount,
    currentTableRowCounts: target.tableRowCounts ?? {},
    bundleTableRowCounts: bundle.tableRowCounts ?? {},
    syncDataAddedCount: quickSync?.addedCount,
    syncDataUpdatedCount: quickSync?.updatedCount,
    syncDataIdenticalCount: quickSync?.identicalCount,
    preUpdateSchemaDiffCount: preUpdateSchemaItems.length,
    preUpdateSchemaItems,
    diskAvailableBytes: target.diskAvailableBytes,
    diskRequiredBytes: target.diskRequiredBytes,
    diskInsufficient,
    diskLowWarning,
    activeVehicles: target.activeVehicles,
    canProceed: !isDowngrade && !diskInsufficient,
  };
}
