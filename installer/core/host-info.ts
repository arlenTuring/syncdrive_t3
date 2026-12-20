import * as fs from 'node:fs';
import * as os from 'node:os';
import { spawnSync } from 'node:child_process';

export interface DiskUsage {
  mount: string;
  device: string;
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  /** 這顆磁碟上放了什麼（系統程式、Docker 資料…） */
  holds: string[];
}

export interface ContainerUsage {
  name: string;
  state: string;
  health: string | null;
  cpuPercent: number | null;
  memBytes: number | null;
}

export interface HostInfo {
  sampledAt: string;
  hostname: string;
  osName: string;
  kernel: string;
  arch: string;
  uptimeSec: number;
  addresses: string[];
  cpu: { model: string; cores: number; usagePercent: number; load: [number, number, number] };
  memory: { totalBytes: number; availableBytes: number; swapTotalBytes: number; swapUsedBytes: number };
  disks: DiskUsage[];
  docker: { available: boolean; imagesBytes: number; volumesBytes: number; containersBytes: number; cacheBytes: number };
  containers: ContainerUsage[];
}

const run = (cmd: string, args: string[]) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 15000 });

function osName(): string {
  try {
    const m = fs.readFileSync('/etc/os-release', 'utf8').match(/^PRETTY_NAME="?([^"\n]+)"?/m);
    if (m) return m[1];
  } catch {
    // not linux
  }
  return `${os.type()} ${os.release()}`;
}

/** CPU 使用率：隔 500 毫秒取兩次累計時間 */
async function cpuUsagePercent(): Promise<number> {
  const snap = () => os.cpus().reduce((a, c) => {
    const t = c.times;
    a.idle += t.idle;
    a.total += t.user + t.nice + t.sys + t.idle + t.irq;
    return a;
  }, { idle: 0, total: 0 });
  const a = snap();
  await new Promise((r) => setTimeout(r, 500));
  const b = snap();
  const total = b.total - a.total;
  return total > 0 ? Math.round((1 - (b.idle - a.idle) / total) * 1000) / 10 : 0;
}

function memory(): HostInfo['memory'] {
  const out = { totalBytes: os.totalmem(), availableBytes: os.freemem(), swapTotalBytes: 0, swapUsedBytes: 0 };
  try {
    const info = fs.readFileSync('/proc/meminfo', 'utf8');
    const kb = (k: string) => Number(info.match(new RegExp(`^${k}:\\s+(\\d+)`, 'm'))?.[1] ?? 0) * 1024;
    out.availableBytes = kb('MemAvailable') || out.availableBytes;
    out.swapTotalBytes = kb('SwapTotal');
    out.swapUsedBytes = out.swapTotalBytes - kb('SwapFree');
  } catch {
    // macOS：沒有 /proc，用 os.freemem
  }
  return out;
}

function disks(installRoot: string): DiskUsage[] {
  const places: Array<[string, string]> = [
    ['/', '作業系統'],
    [installRoot, '系統程式與設定'],
    ['/var/lib/docker', '映像、資料庫、錄影（Docker）'],
    ['/opt/syncdrive_t3_simulator', '模擬器'],
    ['/data', '資料碟'],
  ];
  const byMount = new Map<string, DiskUsage>();
  for (const [p, label] of places) {
    if (!fs.existsSync(p)) continue;
    const r = run('df', ['-kP', p]);
    const row = r.stdout?.trim().split('\n')[1]?.split(/\s+/);
    if (r.status !== 0 || !row || row.length < 6) continue;
    const mount = row.slice(5).join(' ');
    // 綁定掛載（/opt/syncdrive_t3 → /data/…）在 df 會各自列一次；同一顆磁碟只算一次，標最短的掛載點
    const prev = byMount.get(row[0]);
    if (prev && mount.length < prev.mount.length) prev.mount = mount;
    const disk = prev ?? {
      mount,
      device: row[0],
      totalBytes: Number(row[1]) * 1024,
      usedBytes: Number(row[2]) * 1024,
      freeBytes: Number(row[3]) * 1024,
      holds: [],
    };
    if (!disk.holds.includes(label)) disk.holds.push(label);
    byMount.set(row[0], disk);
  }
  return [...byMount.values()];
}

/** docker 的 "1.2GB"、"512MiB" 換成位元組 */
export function parseDockerSize(text: string): number {
  const m = text.trim().match(/^([\d.]+)\s*([kKmMgGtT]?)(i?)B?$/);
  if (!m) return 0;
  const base = m[3] ? 1024 : 1000;
  const pow = { '': 0, k: 1, m: 2, g: 3, t: 4 }[m[2].toLowerCase() as '' | 'k' | 'm' | 'g' | 't'];
  return Math.round(Number(m[1]) * base ** pow);
}

function dockerUsage(dockerBin: string): { docker: HostInfo['docker']; containers: ContainerUsage[] } {
  const empty = { available: false, imagesBytes: 0, volumesBytes: 0, containersBytes: 0, cacheBytes: 0 };
  const df = run(dockerBin, ['system', 'df', '--format', '{{.Type}}\t{{.Size}}']);
  if (df.status !== 0) return { docker: empty, containers: [] };
  const docker = { ...empty, available: true };
  for (const line of df.stdout.trim().split('\n')) {
    const [type, size] = line.split('\t');
    const bytes = parseDockerSize(size ?? '');
    if (type === 'Images') docker.imagesBytes = bytes;
    else if (type === 'Containers') docker.containersBytes = bytes;
    else if (type === 'Local Volumes') docker.volumesBytes = bytes;
    else if (type === 'Build Cache') docker.cacheBytes = bytes;
  }
  const ps = run(dockerBin, ['ps', '-a', '--filter', 'name=^syncdrive_', '--format', '{{.Names}}\t{{.State}}\t{{.Status}}']);
  const stats = run(dockerBin, ['stats', '--no-stream', '--format', '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}']);
  const statByName = new Map<string, [number, number]>();
  for (const line of (stats.stdout ?? '').trim().split('\n').filter(Boolean)) {
    const [name, cpu, mem] = line.split('\t');
    statByName.set(name, [Number.parseFloat(cpu), parseDockerSize((mem ?? '').split('/')[0])]);
  }
  const containers = (ps.stdout ?? '').trim().split('\n').filter(Boolean).map((line) => {
    const [name, state, status] = line.split('\t');
    const health = status?.match(/\((healthy|unhealthy|health: starting)\)/)?.[1] ?? null;
    const s = statByName.get(name);
    return { name, state, health, cpuPercent: s ? s[0] : null, memBytes: s ? s[1] : null };
  });
  containers.sort((a, b) => a.name.localeCompare(b.name));
  return { docker, containers };
}

export async function readHostInfo(installRoot: string, dockerBin: string): Promise<HostInfo> {
  const load = os.loadavg();
  const cpus = os.cpus();
  const usage = await cpuUsagePercent();
  const { docker, containers } = dockerUsage(dockerBin);
  return {
    sampledAt: new Date().toISOString(),
    hostname: os.hostname(),
    osName: osName(),
    kernel: os.release(),
    arch: os.arch(),
    uptimeSec: Math.round(os.uptime()),
    // Docker 自己的橋接網卡不算主機位址
    addresses: Object.entries(os.networkInterfaces())
      .filter(([name]) => !/^(docker|br-|veth)/.test(name))
      .flatMap(([, list]) => list ?? [])
      .filter((n): n is os.NetworkInterfaceInfo => Boolean(n) && n!.family === 'IPv4' && !n!.internal)
      .map((n) => n.address),
    cpu: {
      model: cpus[0]?.model.trim() ?? '',
      cores: cpus.length,
      usagePercent: usage,
      load: [load[0], load[1], load[2]].map((v) => Math.round(v * 100) / 100) as [number, number, number],
    },
    memory: memory(),
    disks: disks(installRoot),
    docker,
    containers,
  };
}
