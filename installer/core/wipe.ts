import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readEnvMap } from './env-file';
import type { CheckItem } from './online-check';
import { SIM_GATE_PORT, SIM_ROOT, removeSimulatorFiles } from './simulator';
import type { ProgressEvent } from './types';

/**
 * 完整清除：把更新器裝上去的東西全部拿掉，清完逐項掃描證明乾淨。
 *
 * Docker 只在「是更新器自己裝的」時才移除（/etc/systemd/system/docker.service 指向
 * /usr/local/bin/dockerd）；主機原本就有的 Docker 只刪我們的容器、映像、資料卷。
 */

const COMPOSE_PROJECT = 'deploy';
const AGENT_UNIT = '/etc/systemd/system/syncdrive-update-agent.service';
const MQTT_CERT_UNIT_FILES = ['mqtt-certs.timer', 'mqtt-certs.service'].map((u) => `/etc/systemd/system/${u}`);
const DOCKER_UNIT = '/etc/systemd/system/docker.service';
const CONTAINERD_UNIT = '/etc/systemd/system/containerd.service';
const DOCKER_BINS = ['containerd', 'containerd-shim-runc-v2', 'ctr', 'docker', 'docker-init', 'docker-proxy', 'dockerd', 'runc'];
const COMPOSE_PLUGINS = ['/usr/local/lib/docker/cli-plugins/docker-compose', '/usr/libexec/docker/cli-plugins/docker-compose'];
const SHIMS = ['/usr/local/bin/curl', '/usr/local/bin/openssl'];
/** install-updater.sh 建的捷徑（指到安裝目錄） */
const UPDATER_LINKS = ['/usr/local/bin/syncdrive-installer', '/usr/local/bin/syncdrive-updater'];
const SHIM_MARK = 'Managed by SyncDrive T3 Installer';
const DOCKER_DATA_DIRS = ['/var/lib/docker', '/var/lib/containerd', '/etc/docker', '/run/docker', '/run/containerd'];
const SYSTEM_PORTS = [80, 1883, 3100, 5432, 6379, 8080, 8189, 8883, 9443];
const SEA_CACHE_DIRS = ['/var/tmp', '/tmp'];

export interface WipeResult {
  steps: string[];
  scan: CheckItem[];
  clean: boolean;
}

const run = (cmd: string, args: string[]) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 300000 });
const exists = (p: string) => fs.existsSync(p);
const readText = (p: string) => (exists(p) ? fs.readFileSync(p, 'utf8') : '');

export function dockerInstalledByUpdater(): boolean {
  return readText(DOCKER_UNIT).includes('ExecStart=/usr/local/bin/dockerd');
}

function dockerUsable(dockerBin: string): boolean {
  return run(dockerBin, ['info']).status === 0;
}

/** 主機上所有使用者家目錄（含 root） */
function homeDirs(): string[] {
  const homes = ['/root'];
  for (const line of readText('/etc/passwd').split('\n')) {
    const home = line.split(':')[5];
    if (home && home.startsWith('/home/') && exists(home)) homes.push(home);
  }
  return [...new Set(homes)];
}

/** 清空目錄內容；它可能是掛載點（例如 /opt/syncdrive_t3 綁在資料碟上），所以只刪裡面 */
function emptyDir(dir: string): void {
  if (!exists(dir)) return;
  for (const name of fs.readdirSync(dir)) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
  if (run('mountpoint', ['-q', dir]).status !== 0) fs.rmSync(dir, { recursive: true, force: true });
}

function isEmptyOrAbsent(dir: string): boolean {
  return !exists(dir) || fs.readdirSync(dir).length === 0;
}

function lines(out: string | null | undefined): string[] {
  return (out ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
}

function ourContainers(dockerBin: string): string[] {
  return [
    ...new Set([
      ...lines(run(dockerBin, ['ps', '-aq', '--filter', `label=com.docker.compose.project=${COMPOSE_PROJECT}`]).stdout),
      ...lines(run(dockerBin, ['ps', '-aq', '--filter', 'name=^syncdrive_']).stdout),
    ]),
  ];
}

function ourImages(dockerBin: string): string[] {
  return lines(run(dockerBin, ['images', '--format', '{{.Repository}}:{{.Tag}}']).stdout).filter((r) =>
    r.startsWith('syncdrive-'),
  );
}

function ourVolumes(dockerBin: string): string[] {
  return lines(run(dockerBin, ['volume', 'ls', '-q', '--filter', `label=com.docker.compose.project=${COMPOSE_PROJECT}`]).stdout);
}

function ufwPorts(): number[] {
  const r = run('ufw', ['status']);
  if (r.status !== 0) return [];
  return SYSTEM_PORTS.filter((p) => new RegExp(`^${p}(/(tcp|udp))?\\s+ALLOW`, 'm').test(r.stdout));
}

function listeningSystemPorts(): number[] {
  const r = run('ss', ['-H', '-ltnu']);
  const ports = new Set<number>();
  for (const line of lines(r.stdout)) {
    const m = line.split(/\s+/)[4]?.match(/:(\d+)$/);
    if (m && SYSTEM_PORTS.includes(Number(m[1]))) ports.add(Number(m[1]));
  }
  return [...ports].sort((a, b) => a - b);
}

/** 正在執行的程式用到的暫存資料夾（/proc/<pid>/exe 指進去的） */
function cachesInUse(): Set<string> {
  const used = new Set<string>();
  for (const pid of fs.existsSync('/proc') ? fs.readdirSync('/proc') : []) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      used.add(path.dirname(fs.readlinkSync(`/proc/${pid}/exe`)));
    } catch {
      // 別人的程序沒權限讀，或已結束
    }
  }
  return used;
}

/** 更新器的執行暫存；正在跑的更新器（這一份或另一個實例）用的那份不算殘留 */
function seaCaches(includeCurrent: boolean): string[] {
  const inUse = includeCurrent ? new Set<string>() : cachesInUse();
  if (!includeCurrent) inUse.add(path.dirname(process.execPath));
  return SEA_CACHE_DIRS.flatMap((d) =>
    exists(d) ? fs.readdirSync(d).filter((n) => n.startsWith('.syncdrive-sea-')).map((n) => path.join(d, n)) : [],
  ).filter((p) => !inUse.has(p));
}

/** 更新器啟動時清掉舊版留下、沒人在用的執行暫存（每換一版執行檔就會多一份） */
export function removeStaleSeaCaches(): void {
  if (process.platform !== 'linux') return;
  for (const dir of seaCaches(false)) fs.rmSync(dir, { recursive: true, force: true });
}

export function executeFullWipe(opts: {
  installRoot: string;
  dockerBin: string;
  onEvent?: (e: ProgressEvent) => void;
}): WipeResult {
  // 開發機（macOS）上也有 syncdrive_* 容器，絕不能在那裡清
  if (process.platform !== 'linux') throw new Error('完整清除只能在 Linux 主機上執行');
  const { installRoot, dockerBin } = opts;
  const steps: string[] = [];
  const total = 8;
  const emit = (stage: string, label: string, done: number) =>
    opts.onEvent?.({ type: 'progress', stage, label, done, total });
  const agentPort = Number(readEnvMap(path.join(installRoot, 'deploy', '.env')).get('UPDATE_AGENT_PORT') || 9443);
  const dockerOurs = dockerInstalledByUpdater();

  emit('agent', '停止更新代理', 0);
  run('systemctl', ['disable', '--now', 'syncdrive-update-agent']);
  if (exists(AGENT_UNIT)) {
    fs.rmSync(AGENT_UNIT, { force: true });
    steps.push(`移除 ${AGENT_UNIT}`);
  }
  run('systemctl', ['disable', '--now', 'mqtt-certs.timer']);
  for (const unit of MQTT_CERT_UNIT_FILES.filter(exists)) {
    fs.rmSync(unit, { force: true });
    steps.push(`移除 ${unit}`);
  }

  emit('containers', '移除容器、映像與資料卷', 1);
  if (dockerUsable(dockerBin)) {
    const composeFile = path.join(installRoot, 'deploy', 'docker-compose.prod.yml');
    const envFile = path.join(installRoot, 'deploy', '.env');
    if (exists(composeFile)) {
      run(dockerBin, [
        'compose', '-f', composeFile, ...(exists(envFile) ? ['--env-file', envFile] : []),
        'down', '-v', '--remove-orphans', '--rmi', 'all', '-t', '20',
      ]);
      steps.push('docker compose down -v --rmi all');
    }
    const containers = ourContainers(dockerBin);
    if (containers.length) run(dockerBin, ['rm', '-f', '-v', ...containers]);
    const volumes = ourVolumes(dockerBin);
    if (volumes.length) run(dockerBin, ['volume', 'rm', '-f', ...volumes]);
    const images = ourImages(dockerBin);
    if (images.length) run(dockerBin, ['rmi', '-f', ...images]);
    for (const net of lines(run(dockerBin, ['network', 'ls', '-q', '--filter', `label=com.docker.compose.project=${COMPOSE_PROJECT}`]).stdout)) {
      run(dockerBin, ['network', 'rm', net]);
    }
    steps.push(`移除容器 ${containers.length}、資料卷 ${volumes.length}、映像 ${images.length}`);
  }

  emit('docker', dockerOurs ? '移除更新器裝的 Docker' : '保留主機原有的 Docker', 2);
  if (dockerOurs) {
    run('systemctl', ['disable', '--now', 'docker', 'containerd']);
    run('pkill', ['-f', 'containerd-shim']);
    // 容器停掉後 overlay 掛載通常已釋放；殘留的先卸掉，不然刪不掉
    const mounts = lines(run('findmnt', ['-rn', '-o', 'TARGET']).stdout)
      .filter((m) => DOCKER_DATA_DIRS.some((d) => m.startsWith(`${d}/`)))
      .sort((a, b) => b.length - a.length);
    for (const m of mounts) run('umount', ['-l', m]);
    for (const unit of [DOCKER_UNIT, CONTAINERD_UNIT]) fs.rmSync(unit, { force: true });
    run('systemctl', ['daemon-reload']);
    for (const bin of DOCKER_BINS) fs.rmSync(path.join('/usr/local/bin', bin), { force: true });
    for (const plugin of COMPOSE_PLUGINS) fs.rmSync(plugin, { force: true });
    for (const dir of DOCKER_DATA_DIRS) emptyDir(dir);
    fs.rmSync('/var/run/docker.sock', { force: true });
    run('groupdel', ['docker']);
    steps.push('移除 Docker 執行檔、服務、資料目錄與 docker 群組');
  } else {
    run('systemctl', ['daemon-reload']);
  }

  emit('shims', '移除主機替代指令', 3);
  for (const shim of SHIMS) {
    if (readText(shim).includes(SHIM_MARK)) {
      fs.rmSync(shim, { force: true });
      steps.push(`移除 ${shim}`);
    }
  }

  for (const link of UPDATER_LINKS) {
    if (fs.lstatSync(link, { throwIfNoEntry: false })) {
      fs.rmSync(link, { force: true });
      steps.push(`移除 ${link}`);
    }
  }

  emit('firewall', '移除防火牆規則', 4);
  for (const port of new Set([80, 3100, 8883, SIM_GATE_PORT, agentPort])) {
    run('ufw', ['delete', 'allow', `${port}/tcp`]);
    if (run('firewall-cmd', ['--state']).status === 0) run('firewall-cmd', ['--permanent', `--remove-port=${port}/tcp`]);
  }
  if (run('firewall-cmd', ['--state']).status === 0) run('firewall-cmd', ['--reload']);
  steps.push(`移除 80、3100、8883、${SIM_GATE_PORT}、更新代理埠的放行規則（保留 SSH 22）`);

  emit('files', '刪除安裝目錄與資料', 5);
  emptyDir(installRoot);
  steps.push(`清空 ${installRoot}`);
  if (exists(SIM_ROOT)) {
    removeSimulatorFiles();
    steps.push(`刪除模擬器 ${SIM_ROOT}`);
  }

  emit('home', '刪除自動開啟與更新器設定', 6);
  for (const home of homeDirs()) {
    for (const p of [path.join(home, '.config', 'autostart', 'syncdrive-t3.desktop'), path.join(home, '.syncdrive')]) {
      if (exists(p)) {
        fs.rmSync(p, { recursive: true, force: true });
        steps.push(`移除 ${p}`);
      }
    }
  }
  // 更新器自己的執行暫存（正在跑的這一份刪了也不影響，下次開啟會重新解出）
  for (const dir of seaCaches(true)) fs.rmSync(dir, { recursive: true, force: true });

  emit('scan', '掃描殘留', 7);
  const scan = scanWipeResidue({ installRoot, dockerBin });
  return { steps, scan, clean: scan.every((i) => i.ok !== false) };
}

/** 逐項確認沒有殘留；可單獨執行（清除後重新掃描） */
/** updaterRunning：從更新器檢查時，它自己正在用的 ~/.syncdrive（執行檔、記錄）不算殘留 */
export function scanWipeResidue(opts: { installRoot: string; dockerBin: string; updaterRunning?: boolean }): CheckItem[] {
  const { installRoot, dockerBin } = opts;
  const items: CheckItem[] = [];
  const add = (label: string, leftovers: string[]) =>
    items.push({ label, ok: leftovers.length === 0, detail: leftovers.length ? leftovers.slice(0, 6).join('、') : undefined });

  const dockerAlive = dockerUsable(dockerBin);
  if (dockerAlive) {
    add('SyncDrive 容器', ourContainers(dockerBin));
    add('SyncDrive 映像', ourImages(dockerBin));
    add('SyncDrive 資料卷', ourVolumes(dockerBin));
  } else {
    items.push({ label: 'SyncDrive 容器、映像、資料卷', ok: true, detail: '主機上已沒有 Docker' });
  }
  const unitFiles = lines(run('systemctl', ['list-unit-files', '--no-legend', 'syncdrive*']).stdout).map((l) => l.split(/\s+/)[0]);
  add('SyncDrive 系統服務', [...[AGENT_UNIT, ...MQTT_CERT_UNIT_FILES].filter(exists), ...unitFiles]);
  // 主機原有的 Docker 還在時，compose 外掛可能是它的套件裝的，不算殘留
  const ourDockerFiles = [
    ...DOCKER_BINS.map((b) => path.join('/usr/local/bin', b)),
    ...(dockerAlive ? [] : COMPOSE_PLUGINS),
  ].filter(exists);
  if (dockerInstalledByUpdater()) ourDockerFiles.push(DOCKER_UNIT);
  if (readText(CONTAINERD_UNIT).includes('/usr/local/bin/containerd')) ourDockerFiles.push(CONTAINERD_UNIT);
  add('更新器裝的 Docker 執行檔', ourDockerFiles);
  if (!dockerAlive && run('sh', ['-c', 'command -v dockerd']).status !== 0) {
    add('Docker 資料目錄', DOCKER_DATA_DIRS.filter((d) => !isEmptyOrAbsent(d)));
    add('docker 群組', run('getent', ['group', 'docker']).status === 0 ? ['docker'] : []);
  }
  add('主機替代指令 curl／openssl', SHIMS.filter((s) => readText(s).includes(SHIM_MARK)));
  add('更新器指令捷徑', UPDATER_LINKS.filter((l) => fs.lstatSync(l, { throwIfNoEntry: false })));
  add(`安裝目錄 ${installRoot}`, isEmptyOrAbsent(installRoot) ? [] : fs.readdirSync(installRoot));
  add(`模擬器目錄 ${SIM_ROOT}`, isEmptyOrAbsent(SIM_ROOT) ? [] : fs.readdirSync(SIM_ROOT));
  add(
    '開機自動開啟與更新器設定',
    homeDirs()
      .flatMap((h) => [
        path.join(h, '.config', 'autostart', 'syncdrive-t3.desktop'),
        ...(opts.updaterRunning ? [] : [path.join(h, '.syncdrive')]),
      ])
      .filter(exists),
  );
  add('更新器執行暫存', seaCaches(false));
  add('防火牆放行規則', ufwPorts().map((p) => `${p}`));
  add('系統埠已關閉', listeningSystemPorts().map((p) => `${p}`));
  return items;
}
