import { execFileSync, spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  createPreUpdateBackup,
  parseHealthcheckCounts,
  pruneOldBackups,
  restoreFromBackup,
  runHealthcheckWithWarmupRetry,
  waitForServicesHealthy,
} from './backup-restore';
import type { BundleReader } from './bundle';
import { resolveDockerBin } from './docker-bin';
import {
  bundledDockerTgz,
  ensureHostCurlAndOpensslShims,
  ensureOfflineDockerRuntime,
  extractTarEntryToFile,
} from './docker-runtime';
import { mergeEnvExamplePreservingExisting, readEnvMap, upsertEnvValues } from './env-file';
import type { UpdaterLogger } from './logger';
import { detectCloudPublicIp } from './online-check';
import { compareExpectedAndActualSchema } from './schema-compare';
import { inspectSchemaInDockerPostgres } from './schema-inspector';
import { analyzeLocalSystem, compareSemver, INSTALL_INCOMPLETE_MARKER } from './target-analyzer';
import type { ProgressEvent, SchemaDiff, UpdateResult } from './types';

export class UpdateRolledBackError extends Error {
  public readonly code = 'UPDATE_FAILED_ROLLED_BACK';

  constructor(
    public readonly rolledBackTo: string,
    public readonly failedStage: string,
    public readonly reason: string,
    /** 備份之前就失敗（系統沒被動過）時是 null */
    public readonly backupDir: string | null,
    public readonly logPath: string,
  ) {
    super(`更新失敗，已還原為 ${rolledBackTo}（${failedStage}：${reason}）`);
    this.name = 'UpdateRolledBackError';
  }
}

export class UpdateManualInterventionError extends Error {
  public readonly code = 'ROLLBACK_FAILED_MANUAL_REQUIRED';

  constructor(
    public readonly failedStage: string,
    public readonly reason: string,
    public readonly rollbackReason: string,
    public readonly backupDir: string | null,
    public readonly logPath: string,
  ) {
    super(`需要人工處理（備份：${backupDir ?? '尚未建立'}；紀錄：${logPath}；原因：${rollbackReason}）`);
    this.name = 'UpdateManualInterventionError';
  }
}

/** 更新、還原、清空資料庫同時只能跑一個（命令列、網頁、遠端代理共用同一把鎖） */
export function withUpdateLock<T>(installRoot: string, run: () => T): T {
  const lockPath = path.join(installRoot, 'updater', 'update.lock');
  // 連開機編號一起記：斷電重開後行程編號會被別人用到，不能當成還在跑
  const bootFile = '/proc/sys/kernel/random/boot_id';
  const bootId = fs.existsSync(bootFile) ? fs.readFileSync(bootFile, 'utf8').trim() : '';
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  if (fs.existsSync(lockPath)) {
    const [pid, lockedBoot = ''] = fs.readFileSync(lockPath, 'utf8').trim().split(' ');
    // 同一個行程（長駐的代理、網頁）自己就只准一個工作，留下的鎖是上次異常中止的
    if (Number(pid) !== process.pid && lockedBoot === bootId && isProcessAlive(Number(pid))) {
      throw new Error(`另一個更新或還原正在執行（行程 ${pid}），請等它結束再試`);
    }
    fs.rmSync(lockPath, { force: true });
  }
  fs.writeFileSync(lockPath, `${process.pid} ${bootId}\n`, { flag: 'wx' });
  try {
    return run();
  } finally {
    fs.rmSync(lockPath, { force: true });
  }
}

function isProcessAlive(pid: number): boolean {
  if (!(pid > 0)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

const PRESERVED_APP_RELATIVE_PATHS = new Set([
  'deploy/.env',
  'deploy/.htpasswd',
  'deploy/.htpasswd-web',
  'deploy/.htpasswd-external',
  'deploy/.htpasswd-vendor',
  'deploy/mqtt-credentials.txt',
  'mosquitto/config/passwordfile',
]);

function isPreservedAppPath(relUnderInstallRoot: string): boolean {
  if (PRESERVED_APP_RELATIVE_PATHS.has(relUnderInstallRoot)) return true;
  if (relUnderInstallRoot.startsWith('mosquitto/certs/')) return true;
  return false;
}

export function summarizeOneLineError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').trim())
    .filter((l) => l.length > 0);
  // migrate.sh 的「Migration …：檔名」要先講，才知道是哪一支；SQL 錯誤接在後面
  const migration = lines.findIndex((l) => /^(尚有未執行 |有部署 |順序表含非部署 )?Migration .*：/.test(l));
  const parts = migration < 0 ? [] : [lines[migration] + (lines[migration].endsWith('：') ? (lines[migration + 1] ?? '') : '')];
  const reason = lines.find((l) => /ERROR:|失敗|不符|缺少|語法|syntax|violates|refused/i.test(l));
  if (reason && reason !== lines[migration]) parts.push(reason);
  return (parts.join('；') || lines[lines.length - 1] || '未知錯誤').slice(0, 300);
}

export { parseHealthcheckCounts };

function loadImagesFromBundle(args: {
  bundle: BundleReader;
  dockerBin: string;
  logger: UpdaterLogger;
  onDetail?: (file: string) => void;
}): void {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncdrive-imgload-'));
  try {
    for (const tarRel of ['images/thirdparty.tar', 'images/syncdrive.tar']) {
      if (!args.bundle.tar.has(tarRel)) {
        throw new Error(`更新包缺少映像檔：${tarRel}`);
      }
      args.onDetail?.(tarRel);
      const tmpTar = path.join(tmpDir, path.basename(tarRel));
      extractTarEntryToFile(args.bundle, tarRel, tmpTar, 0o600);
      const res = spawnSync(args.dockerBin, ['load', '-i', tmpTar], { encoding: 'utf8' });
      fs.rmSync(tmpTar, { force: true });
      args.logger.recordCommand(`docker load -i ${tarRel}`, res.status ?? 1, res.stdout + res.stderr);
      if (res.status !== 0) {
        throw new Error(`匯入映像 ${tarRel} 失敗：${summarizeOneLineError(res.stderr || res.stdout)}`);
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function extractBundleAppFiles(args: {
  bundle: BundleReader;
  installRoot: string;
  preserveSecrets: boolean;
}): void {
  fs.mkdirSync(args.installRoot, { recursive: true });

  // 清空舊的 SQL Migration 目錄，避免舊檔或測試殘留觸發 migrate.sh 清單檢查錯誤
  for (const migDir of [
    path.join(args.installRoot, 'deploy', 'migrations'),
    path.join(args.installRoot, 'backend', 'src', 'database', 'migrations'),
  ]) {
    fs.rmSync(migDir, { recursive: true, force: true });
  }

  for (const entry of args.bundle.tar.list()) {
    if (!entry.path.startsWith('app/')) continue;
    const rel = entry.path.slice('app/'.length);
    if (!rel) continue;
    const dest = path.join(args.installRoot, rel);
    if (args.preserveSecrets && isPreservedAppPath(rel) && fs.existsSync(dest)) {
      continue;
    }
    const mode = rel.endsWith('.sh') ? 0o755 : entry.mode || 0o644;
    extractTarEntryToFile(args.bundle, entry.path, dest, mode);
  }

  const deployDir = path.join(args.installRoot, 'deploy');
  if (fs.existsSync(deployDir)) {
    for (const fn of fs.readdirSync(deployDir)) {
      if (fn.endsWith('.sh')) {
        fs.chmodSync(path.join(deployDir, fn), 0o755);
      }
    }
  }
}

export const MQTT_CERT_UNITS = ['mqtt-certs.service', 'mqtt-certs.timer'];

// 每日續簽 MQTT 憑證；單元檔寫死 /opt/syncdrive_t3，換成實際安裝位置
export function installMqttCertRenewTimer(installRoot: string, logger: UpdaterLogger, unitDir = '/etc/systemd/system'): boolean {
  const srcDir = path.join(installRoot, 'deploy', 'systemd');
  if (!MQTT_CERT_UNITS.every((u) => fs.existsSync(path.join(srcDir, u)))) {
    logger.info('更新包沒有 deploy/systemd 的 MQTT 憑證續簽排程，略過');
    return false;
  }
  for (const u of MQTT_CERT_UNITS) {
    const text = fs.readFileSync(path.join(srcDir, u), 'utf8').split('/opt/syncdrive_t3/').join(`${installRoot}/`);
    fs.writeFileSync(path.join(unitDir, u), text, 'utf8');
  }
  if (unitDir === '/etc/systemd/system') {
    spawnSync('systemctl', ['daemon-reload']);
    spawnSync('systemctl', ['enable', '--now', 'mqtt-certs.timer']);
  }
  logger.info('已啟用每日 MQTT 憑證續簽 mqtt-certs.timer');
  return true;
}

function installAgentBinaryAndSystemdUnit(
  bundle: BundleReader,
  installRoot: string,
  logger: UpdaterLogger,
): void {
  fs.mkdirSync(path.join(installRoot, 'releases'), { recursive: true });
  // 正在執行的那份可能已被刪掉（例如同一次執行裡先做了完整清除）：不在了就改用更新包附的
  const runningBin = runningLinuxSeaBinary();
  const selfBin = runningBin && fs.existsSync(runningBin) ? runningBin : null;
  if (!selfBin && !bundle.tar.has('bin/syncdrive-installer-linux-x64')) return;
  const updaterDir = path.join(installRoot, 'updater');
  const agentDst = path.join(updaterDir, 'bin', 'syncdrive-installer-linux-x64');
  const tmpDst = `${agentDst}.next`;
  fs.mkdirSync(path.dirname(agentDst), { recursive: true });
  const sha = (file: string) =>
    fs.existsSync(file) ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') : '';
  const before = sha(agentDst);
  // 正在執行的更新器（例如 USB 上的）通常比更新包打包時附的新，優先裝它；
  // 工作就在更新代理裡跑（遠端更新、主系統的系統資料更新）時改裝更新包附的那份
  if (selfBin && selfBin !== agentDst) {
    fs.copyFileSync(selfBin, tmpDst);
    fs.chmodSync(tmpDst, 0o755);
    fs.renameSync(tmpDst, agentDst);
  } else if (bundle.tar.has('bin/syncdrive-installer-linux-x64')) {
    extractTarEntryToFile(bundle, 'bin/syncdrive-installer-linux-x64', tmpDst, 0o755);
    fs.renameSync(tmpDst, agentDst);
  }
  const agentReplaced = sha(agentDst) !== before;

  for (const helperName of [
    'launch-updater.sh',
    'install-updater.sh',
    'SyncDrive-Updater.desktop',
  ]) {
    const bundleEntry = `app/deploy/updater/${helperName}`;
    if (bundle.tar.has(bundleEntry)) {
      extractTarEntryToFile(
        bundle,
        bundleEntry,
        path.join(updaterDir, helperName),
        0o755,
      );
    }
  }

  const installScript = path.join(updaterDir, 'install-updater.sh');
  if (fs.existsSync(installScript)) {
    try {
      spawnSync('bash', [installScript, agentDst], {
        cwd: installRoot,
        env: { ...process.env, SYNCDRIVE_INSTALL_DIR: installRoot },
      });
    } catch {
      // ignore if non-root
    }
  }

  if (fs.existsSync('/run/systemd/system')) {
    const unitContent = `[Unit]
Description=SyncDrive T3 Remote Update Agent
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${installRoot}
Environment=SYNCDRIVE_INSTALL_DIR=${installRoot}
ExecStart=${agentDst} agent
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
`;
    try {
      fs.writeFileSync('/etc/systemd/system/syncdrive-update-agent.service', unitContent, 'utf8');
      spawnSync('systemctl', ['daemon-reload']);
      spawnSync('systemctl', ['enable', 'syncdrive-update-agent']);
      logger.info('已寫入並啟用更新器、桌面捷徑與 systemd 服務 syncdrive-update-agent');
      installMqttCertRenewTimer(installRoot, logger);
      if (agentReplaced) {
        // 換了執行檔就重開代理才會用新版；延後 30 秒，工作可能就在代理裡跑，要先把結果送完
        spawnSync('systemd-run', ['--on-active=30', '--', 'systemctl', 'restart', 'syncdrive-update-agent']);
        logger.info('更新代理換新，30 秒後重新啟動');
      }
    } catch {
      // ignore if non-root
    }
  }
  allowAgentPortInHostFirewall(installRoot, logger);
}

/** bootstrap.sh 會重設主機防火牆只留 22/80/3100：代理的埠要另外放行，不然裝好就不能遠端更新。 */
function allowAgentPortInHostFirewall(installRoot: string, logger: UpdaterLogger): void {
  const port = Number(readEnvMap(path.join(installRoot, 'deploy', '.env')).get('UPDATE_AGENT_PORT') || 9443);
  const ufw = spawnSync('ufw', ['status'], { encoding: 'utf8' });
  if (ufw.status === 0 && /Status:\s*active/i.test(ufw.stdout)) {
    spawnSync('ufw', ['allow', `${port}/tcp`]);
    logger.info(`主機防火牆 ufw 已放行更新代理 ${port}/tcp`);
    return;
  }
  if (spawnSync('firewall-cmd', ['--state']).status === 0) {
    spawnSync('firewall-cmd', ['--permanent', `--add-port=${port}/tcp`]);
    spawnSync('firewall-cmd', ['--reload']);
    logger.info(`主機防火牆 firewalld 已放行更新代理 ${port}/tcp`);
  }
}

function runningLinuxSeaBinary(): string | null {
  if (process.platform !== 'linux' || process.arch !== 'x64') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const sea = require('node:sea') as { isSea?: () => boolean };
    // Linux 版是外殼程式解開 musl 執行環境再啟動，execPath 指到快取裡的載入器；外殼路徑由它帶在環境變數
    return sea.isSea?.() ? (process.env.SYNCDRIVE_SEA_WRAPPER_PATH ?? null) : null;
  } catch {
    return null;
  }
}

/** 執行更新器的桌面使用者（launch-updater.sh 以 pkexec／sudo 提權時帶入 SUDO_USER）。 */
function resolveDesktopUser(): { name: string; uid: number; gid: number; home: string } | null {
  let name = process.env.SUDO_USER ?? '';
  if (!name && process.env.PKEXEC_UID) {
    name = spawnSync('id', ['-nu', process.env.PKEXEC_UID], { encoding: 'utf8' }).stdout.trim();
  }
  if (!name || name === 'root') return null;
  const line = fs
    .readFileSync('/etc/passwd', 'utf8')
    .split('\n')
    .find((l) => l.startsWith(`${name}:`));
  if (!line) return null;
  const f = line.split(':');
  return { name, uid: Number(f[2]), gid: Number(f[3]), home: f[5] };
}

const OPEN_PORTAL_SCRIPT = `#!/usr/bin/env bash
# SyncDrive T3：登入桌面後等系統網頁起來，再用預設瀏覽器開啟（由安裝更新器建立）
for _ in $(seq 1 150); do
  (exec 3<>/dev/tcp/127.0.0.1/80) 2>/dev/null && break
  sleep 2
done
exec xdg-open http://127.0.0.1/
`;

/**
 * 重開機後系統自動開啟：
 * 1. Docker 設為開機啟動（容器都是 restart: always，Docker 起來就跟著起來）。
 * 2. 桌面使用者登入後自動用瀏覽器開系統畫面。
 */
export function ensureBootAutostart(installRoot: string, logger: UpdaterLogger): void {
  if (process.platform !== 'linux') return;
  if (fs.existsSync('/run/systemd/system')) {
    spawnSync('systemctl', ['enable', 'containerd', 'docker'], { stdio: 'ignore' });
  }
  const user = resolveDesktopUser();
  if (!user) {
    logger.info('找不到桌面使用者，略過登入後自動開啟系統畫面');
    return;
  }
  const script = path.join(installRoot, 'updater', 'open-portal.sh');
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.writeFileSync(script, OPEN_PORTAL_SCRIPT, { mode: 0o755 });
  fs.chmodSync(script, 0o755);

  const configDir = path.join(user.home, '.config');
  const autostartDir = path.join(configDir, 'autostart');
  for (const dir of [configDir, autostartDir]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { mode: 0o755 });
      fs.chownSync(dir, user.uid, user.gid);
    }
  }
  const entry = path.join(autostartDir, 'syncdrive-t3.desktop');
  fs.writeFileSync(
    entry,
    `[Desktop Entry]\nType=Application\nName=SyncDrive T3\nComment=開機後自動開啟 SyncDrive T3 系統畫面\nExec=${script}\nTerminal=false\nX-GNOME-Autostart-enabled=true\n`,
    { mode: 0o644 },
  );
  fs.chownSync(entry, user.uid, user.gid);
  logger.info(`已設定開機啟動 Docker，以及 ${user.name} 登入後自動開啟系統畫面`);
}

/** 把 .env 裡的密碼、金鑰值從文字中遮掉 */
export function redactEnvSecrets(text: string, envPath: string): string {
  let out = text;
  for (const [key, value] of readEnvMap(envPath)) {
    if (/PASSWORD|SECRET|TOKEN|API_KEY/.test(key) && value.length >= 8) out = out.split(value).join('[REDACTED]');
  }
  return out;
}

function detectHostPortalUrl(installRoot: string): string {
  const envMap = readEnvMap(path.join(installRoot, 'deploy', '.env'));
  const host = envMap.get('MQTT_PUBLIC_HOST') || '127.0.0.1';
  return `http://${host}/`;
}

export function executeSystemUpdate(opts: Parameters<typeof runSystemUpdate>[0]): UpdateResult {
  const installRoot = opts.installRoot ?? process.env.SYNCDRIVE_INSTALL_DIR ?? '/opt/syncdrive_t3';
  return withUpdateLock(installRoot, () => runSystemUpdate(opts));
}

function runSystemUpdate(opts: {
  bundle: BundleReader;
  installRoot?: string;
  dockerBin?: string;
  logger: UpdaterLogger;
  onEvent?: (e: ProgressEvent) => void;
  /** 共用密碼（更新倉庫密碼）：全新安裝時直接當這台的更新代理密碼 */
  sharedPassword?: string;
}): UpdateResult {
  const installRoot = opts.installRoot ?? process.env.SYNCDRIVE_INSTALL_DIR ?? '/opt/syncdrive_t3';
  const docker = resolveDockerBin(opts.dockerBin);
  const summary = opts.bundle.verifyAndAnalyze();
  const newVersion = summary.manifest.appVersion;
  const newImageTag = `v${newVersion}`;

  const currentTarget = analyzeLocalSystem({
    installRoot,
    bundleBytes: summary.totalBytes,
    dockerBin: docker,
  });

  if (
    currentTarget.installed &&
    currentTarget.appVersion &&
    compareSemver(newVersion, currentTarget.appVersion) < 0
  ) {
    throw new Error(`更新包版本 (${newVersion}) 比目前系統版本 (${currentTarget.appVersion}) 舊，不支援降版`);
  }

  const emit = (stage: string, label: string, done?: number, total?: number, detail?: string) => {
    opts.onEvent?.({ type: 'progress', stage, label, done, total, detail });
  };

  // ═══════════════════════════════════════════════════════════
  // 路徑 A：全新安裝（§5.5 第 321–322 行，不匯入任何起始資料）
  // ═══════════════════════════════════════════════════════════
  if (!currentTarget.installed) {
    const totalSteps = 7;
    // 中斷補做：每一步都可重跑（Docker 已裝就略過、bootstrap 保留既有 .env 與憑證）
    const resuming = Boolean(currentTarget.incompleteInstall);
    const marker = path.join(installRoot, 'updater', INSTALL_INCOMPLETE_MARKER);
    fs.mkdirSync(path.dirname(marker), { recursive: true });
    fs.writeFileSync(marker, `${newVersion} ${new Date().toISOString()}\n`);
    if (resuming) opts.logger.info('上次安裝未完成，接著補做');

    // 1. 安裝容器引擎
    let t0 = opts.logger.stageStart('runtime', '安裝容器引擎');
    emit('runtime', '安裝容器引擎', 0, totalSteps, path.basename(bundledDockerTgz(opts.bundle), '.tgz'));
    ensureOfflineDockerRuntime(opts.bundle, opts.logger);
    opts.logger.stageEnd('runtime', t0, 'OK');

    // 2. 匯入映像
    t0 = opts.logger.stageStart('images', '匯入映像');
    emit('images', '匯入映像', 1, totalSteps);
    loadImagesFromBundle({
      bundle: opts.bundle,
      dockerBin: docker,
      logger: opts.logger,
      onDetail: (f) => emit('images', '匯入映像', 1, totalSteps, f),
    });
    ensureHostCurlAndOpensslShims(`syncdrive-backend:${newImageTag}`, opts.logger);
    opts.logger.stageEnd('images', t0, 'OK');

    // 3. 更新部署檔
    t0 = opts.logger.stageStart('files', '更新部署檔');
    emit('files', '更新部署檔', 2, totalSteps, installRoot);
    extractBundleAppFiles({ bundle: opts.bundle, installRoot, preserveSecrets: resuming });
    opts.logger.stageEnd('files', t0, 'OK');

    // 5 & 6. 初始化空資料庫、Migration 與啟動服務（重用 deploy/bootstrap.sh）
    t0 = opts.logger.stageStart('bootstrap', '初始化資料庫、Migration 與啟動服務');
    emit('migration', '資料庫 Migration', 4, totalSteps, 'deploy/bootstrap.sh');
    // 雲端主機網卡上只有內網 IP：先問到對外 IP，登入網址與 MQTT 憑證才會對；車輛連線預設對外開
    const publicIp = detectCloudPublicIp();
    if (publicIp) opts.logger.info(`對外位址（雲端 metadata）：${publicIp}`);
    const bootRes = spawnSync(path.join(installRoot, 'deploy', 'bootstrap.sh'), [], {
      cwd: installRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:${process.env.PATH ?? ''}`,
        ...(publicIp ? { SYNCDRIVE_PUBLIC_HOST: publicIp } : {}),
        SYNCDRIVE_MQTT_BIND: '0.0.0.0',
      },
    });
    const envPath = path.join(installRoot, 'deploy', '.env');
    // bootstrap 會把產生的帳密印出來：寫進記錄檔前遮掉
    const bootOut = redactEnvSecrets(bootRes.stdout + bootRes.stderr, envPath);
    opts.logger.recordCommand('./deploy/bootstrap.sh', bootRes.status ?? 1, bootOut);
    if (bootRes.status !== 0) {
      opts.logger.stageEnd('bootstrap', t0, 'FAIL');
      throw new Error(`初始化服務失敗：${summarizeOneLineError(redactEnvSecrets(bootRes.stderr || bootRes.stdout, envPath))}`);
    }

    const envMerge = mergeEnvExamplePreservingExisting({
      envPath,
      envExamplePath: path.join(installRoot, 'deploy', '.env.example'),
      newImageTag,
      preferredAgentToken: opts.sharedPassword,
    });

    emit('start', '啟動服務', 5, totalSteps, '等待健康檢查');
    waitForServicesHealthy({ installRoot, dockerBin: docker, timeoutSec: 180, logger: opts.logger });
    opts.logger.stageEnd('bootstrap', t0, 'OK');

    // 7. 驗收
    t0 = opts.logger.stageStart('healthcheck', '驗收');
    emit('healthcheck', '驗收', 6, totalSteps, 'deploy/healthcheck.sh');
    const hcCounts = runHealthcheckWithWarmupRetry({
      installRoot,
      logger: opts.logger,
      cmdLabel: './deploy/healthcheck.sh',
    });
    if (hcCounts.status !== 0 || hcCounts.failed > 0) {
      opts.logger.stageEnd('healthcheck', t0, 'FAIL');
      throw new Error(`系統驗收未通過（通過 ${hcCounts.passed} 項，失敗 ${hcCounts.failed} 項）`);
    }
    opts.logger.stageEnd('healthcheck', t0, 'OK', `通過 ${hcCounts.passed} 項`);

    // 8. 安裝/更新 agent 執行檔與版本記錄
    emit('agent', '更新 agent', 7, totalSteps);
    installAgentBinaryAndSystemdUnit(opts.bundle, installRoot, opts.logger);
    ensureBootAutostart(installRoot, opts.logger);
    const verFile = path.join(installRoot, 'updater', 'current-version');
    fs.mkdirSync(path.dirname(verFile), { recursive: true });
    fs.writeFileSync(verFile, `${newVersion}\n`, 'utf8');
    fs.rmSync(marker, { force: true });

    return {
      previousVersion: null,
      newVersion,
      freshInstall: true,
      backupDir: null,
      healthcheckPassed: hcCounts.passed,
      healthcheckFailed: hcCounts.failed,
      // 用了共用密碼就不再顯示；只有自己產生的新密碼才要交給使用者
      agentToken: envMerge.createdNewToken && !opts.sharedPassword ? envMerge.agentToken : undefined,
      portalUrl: detectHostPortalUrl(installRoot),
    };
  }

  // ═══════════════════════════════════════════════════════════
  // 路徑 B：既有系統更新（§5.5 第 310–333 行，含自動復原）
  // ═══════════════════════════════════════════════════════════
  const totalSteps = 8;
  const envPath = path.join(installRoot, 'deploy', '.env');
  const previousVersion = currentTarget.appVersion ?? '舊版';

  let t0 = 0;
  let currentStageLabel = '匯入映像';
  let servicesStopped = false;
  let backupDir: string | null = null;
  let migrationStarted = false;

  try {
    // 1. 匯入映像（保留舊版映像不刪；服務照常運作）
    t0 = opts.logger.stageStart('images', currentStageLabel);
    emit('images', currentStageLabel, 0, totalSteps);
    loadImagesFromBundle({
      bundle: opts.bundle,
      dockerBin: docker,
      logger: opts.logger,
      onDetail: (f) => emit('images', currentStageLabel, 0, totalSteps, f),
    });
    ensureHostCurlAndOpensslShims(`syncdrive-backend:${newImageTag}`, opts.logger);
    opts.logger.stageEnd('images', t0, 'OK');

    // 2. 停止服務（停後端、影像 worker、前端；資料庫保持執行）
    currentStageLabel = '停止服務';
    servicesStopped = true;
    t0 = opts.logger.stageStart('stop', currentStageLabel);
    emit('stop', currentStageLabel, 1, totalSteps);
    const stopRes = spawnSync(
      docker,
      ['stop', 'syncdrive_web', 'syncdrive_backend', 'syncdrive_video_worker'],
      { encoding: 'utf8' },
    );
    opts.logger.recordCommand('docker stop syncdrive_web syncdrive_backend syncdrive_video_worker', stopRes.status ?? 0, stopRes.stdout + stopRes.stderr);
    opts.logger.stageEnd('stop', t0, 'OK');

    // 3. 備份：一定要在停止服務之後，不然備份後才寫入的資料在還原時會不見
    currentStageLabel = '備份';
    t0 = opts.logger.stageStart('backup', currentStageLabel);
    emit('backup', currentStageLabel, 2, totalSteps);
    backupDir = createPreUpdateBackup({
      installRoot,
      previousVersion: currentTarget.appVersion,
      newVersion,
      dockerBin: docker,
      logger: opts.logger,
    });
    opts.logger.stageEnd('backup', t0, 'OK', backupDir);

    // 4. 更新部署檔（保留 .env、憑證、MQTT 帳密，只補 .env.example 新鍵）。
    // IMAGE_TAG 先不換：中途斷電時舊版會自己起來，版本要照實顯示舊版，才會被要求重跑
    currentStageLabel = '更新部署檔';
    t0 = opts.logger.stageStart('files', currentStageLabel);
    emit('files', currentStageLabel, 3, totalSteps);
    extractBundleAppFiles({ bundle: opts.bundle, installRoot, preserveSecrets: true });
    mergeEnvExamplePreservingExisting({
      envPath,
      envExamplePath: path.join(installRoot, 'deploy', '.env.example'),
      newImageTag: readEnvMap(envPath).get('IMAGE_TAG') ?? newImageTag,
    });
    opts.logger.stageEnd('files', t0, 'OK');

    // 5. 資料庫 Migration（deploy/migrate.sh 後再 --verify）
    currentStageLabel = '資料庫 Migration';
    migrationStarted = true;
    t0 = opts.logger.stageStart('migration', currentStageLabel);
    emit('migration', currentStageLabel, 4, totalSteps, 'deploy/migrate.sh');
    for (const migArgs of [[], ['--verify']] as string[][]) {
      const migRes = spawnSync(path.join(installRoot, 'deploy', 'migrate.sh'), migArgs, {
        cwd: installRoot,
        encoding: 'utf8',
        env: { ...process.env, DOCKER: docker, DB_CONTAINER: 'syncdrive_postgres' },
      });
      opts.logger.recordCommand(
        `./deploy/migrate.sh ${migArgs.join(' ')}`.trim(),
        migRes.status ?? 1,
        (migRes.stdout ?? '') + (migRes.stderr ?? ''),
      );
      if (migRes.status !== 0) {
        opts.logger.stageEnd('migration', t0, 'FAIL');
        throw new Error(summarizeOneLineError(migRes.stderr || migRes.stdout));
      }
    }
    opts.logger.stageEnd('migration', t0, 'OK');

    // 6. 啟動服務
    currentStageLabel = '啟動服務';
    t0 = opts.logger.stageStart('start', currentStageLabel);
    emit('start', currentStageLabel, 5, totalSteps, `docker compose up -d (${newImageTag})`);
    const upRes = spawnSync(
      docker,
      ['compose', '-f', 'deploy/docker-compose.prod.yml', '--env-file', 'deploy/.env', 'up', '-d', '--no-build'],
      {
        cwd: installRoot,
        encoding: 'utf8',
        env: { ...process.env, IMAGE_TAG: newImageTag, DB_SYNCHRONIZE: 'false' },
      },
    );
    opts.logger.recordCommand('docker compose up -d --no-build', upRes.status ?? 1, upRes.stdout + upRes.stderr);
    if (upRes.status !== 0) {
      opts.logger.stageEnd('start', t0, 'FAIL');
      throw new Error(summarizeOneLineError(upRes.stderr || upRes.stdout));
    }
    waitForServicesHealthy({ installRoot, dockerBin: docker, timeoutSec: 180, logger: opts.logger });
    opts.logger.stageEnd('start', t0, 'OK');

    // 7. 驗收
    currentStageLabel = '驗收';
    t0 = opts.logger.stageStart('healthcheck', currentStageLabel);
    emit('healthcheck', currentStageLabel, 6, totalSteps, 'deploy/healthcheck.sh');
    const hcCounts = runHealthcheckWithWarmupRetry({
      installRoot,
      logger: opts.logger,
      cmdLabel: './deploy/healthcheck.sh',
    });
    if (hcCounts.status !== 0 || hcCounts.failed > 0) {
      opts.logger.stageEnd('healthcheck', t0, 'FAIL');
      throw new Error(`驗收未通過（通過 ${hcCounts.passed} 項，失敗 ${hcCounts.failed} 項）`);
    }
    opts.logger.stageEnd('healthcheck', t0, 'OK', `通過 ${hcCounts.passed} 項`);

    // 驗收過了才算換成新版
    upsertEnvValues(envPath, { IMAGE_TAG: newImageTag });

    // 8. 更新 agent 與清理舊備份（只留最近 5 份）
    currentStageLabel = '更新 agent';
    emit('agent', currentStageLabel, 7, totalSteps);
    installAgentBinaryAndSystemdUnit(opts.bundle, installRoot, opts.logger);
    ensureBootAutostart(installRoot, opts.logger);
    const verFile = path.join(installRoot, 'updater', 'current-version');
    fs.mkdirSync(path.dirname(verFile), { recursive: true });
    fs.writeFileSync(verFile, `${newVersion}\n`, 'utf8');

    pruneOldBackups(installRoot, 5, opts.logger);
    emit('done', '更新完成', 8, totalSteps);

    return {
      previousVersion: currentTarget.appVersion,
      newVersion,
      freshInstall: false,
      backupDir,
      healthcheckPassed: hcCounts.passed,
      healthcheckFailed: hcCounts.failed,
    };
  } catch (updateErr) {
    const reason = summarizeOneLineError(updateErr);
    opts.logger.error(`更新於階段「${currentStageLabel}」失敗：${reason}`);

    try {
      if (!servicesStopped) {
        // §5.5：第 1 步失敗：系統還沒動過
        opts.logger.info('匯入映像失敗，系統維持原狀');
      } else if (!backupDir) {
        // §5.5：第 2、3 步失敗：檔案與資料庫都沒動過，把停掉的服務開回來就好
        emit('rollback', `更新失敗，正在重新啟動 ${previousVersion}`);
        const startRes = spawnSync(
          docker,
          ['start', 'syncdrive_backend', 'syncdrive_video_worker', 'syncdrive_web'],
          { encoding: 'utf8' },
        );
        opts.logger.recordCommand('docker start syncdrive_backend syncdrive_video_worker syncdrive_web', startRes.status ?? 1, (startRes.stdout ?? '') + (startRes.stderr ?? ''));
        waitForServicesHealthy({ installRoot, dockerBin: docker, timeoutSec: 180, logger: opts.logger });
      } else {
        // §5.5：第 4～7 步失敗：自動復原（若第 5 步已開始則一併還原資料庫）
        emit('rollback', `更新失敗，正在還原為 ${previousVersion}`, undefined, undefined, backupDir);
        restoreFromBackup({
          backupDir,
          installRoot,
          restoreDb: migrationStarted,
          dockerBin: docker,
          logger: opts.logger,
        });
        ensureHostCurlAndOpensslShims(`syncdrive-backend:v${previousVersion}`, opts.logger);
      }
    } catch (rollbackErr) {
      const rbReason = summarizeOneLineError(rollbackErr);
      opts.logger.error(`自動復原失敗：${rbReason}`);
      throw new UpdateManualInterventionError(
        currentStageLabel,
        reason,
        rbReason,
        backupDir,
        opts.logger.logPath,
      );
    }

    throw new UpdateRolledBackError(
      previousVersion,
      currentStageLabel,
      reason,
      backupDir,
      opts.logger.logPath,
    );
  }
}

/**
 * §5.6：步驟五「重新執行 Migration」重跑步驟四的第 5 步（deploy/migrate.sh --reapply 與 --verify），完成後自動再比一次。
 */
export function reapplyTargetMigrationsAndCompare(opts: {
  bundle: BundleReader;
  installRoot?: string;
  dockerBin?: string;
  logger: UpdaterLogger;
  onEvent?: (e: ProgressEvent) => void;
}): SchemaDiff {
  const installRoot = opts.installRoot ?? process.env.SYNCDRIVE_INSTALL_DIR ?? '/opt/syncdrive_t3';
  const docker = resolveDockerBin(opts.dockerBin);
  const summary = opts.bundle.verifyAndAnalyze();

  opts.onEvent?.({
    type: 'progress',
    stage: 'reapply',
    label: '重新執行 Migration',
    done: 0,
    total: 2,
    detail: 'deploy/migrate.sh --reapply',
  });

  for (const migArgs of [['--reapply'], ['--verify']]) {
    const migRes = spawnSync(path.join(installRoot, 'deploy', 'migrate.sh'), migArgs, {
      cwd: installRoot,
      encoding: 'utf8',
      env: { ...process.env, DOCKER: docker, DB_CONTAINER: 'syncdrive_postgres' },
    });
    opts.logger.recordCommand(
      `./deploy/migrate.sh ${migArgs.join(' ')}`,
      migRes.status ?? 1,
      (migRes.stdout ?? '') + (migRes.stderr ?? ''),
    );
    if (migRes.status !== 0) {
      throw new Error(`重新執行 Migration 失敗：${summarizeOneLineError(migRes.stderr || migRes.stdout)}`);
    }
  }

  opts.onEvent?.({
    type: 'progress',
    stage: 'current',
    label: '讀取目前結構',
    done: 0,
    total: 6,
  });
  const actual = inspectSchemaInDockerPostgres({
    dockerBin: docker,
    container: 'syncdrive_postgres',
  });
  return compareExpectedAndActualSchema(summary.schema, actual, opts.onEvent);
}
