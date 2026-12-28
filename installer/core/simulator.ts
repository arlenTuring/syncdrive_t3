import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readEnvMap } from './env-file';
import type { CheckItem } from './online-check';
import { publicHostOf } from './online-check';
import { fetchRepoFile } from './release-repo';
import { verifyManifestSignature } from './signing';
import type { ProgressEvent } from './types';

/**
 * 模擬器：我方內部排班調度與廠驗測試用，跟主系統裝在同一台。
 *
 * 執行環境借用主系統的後端映像（同一版 Node 20），不另外帶映像；
 * 程式與資料放 SIM_ROOT，模擬器只聽 127.0.0.1:4300，對外由密碼入口 8080 轉進去。
 */
export const SIM_ROOT = process.env.SYNCDRIVE_SIM_DIR ?? '/opt/syncdrive_t3_simulator';
export const SIM_CONTAINER = 'syncdrive_simulator';
export const SIM_GATE_CONTAINER = 'syncdrive_simulator_gate';
/** 模擬攝影機：接在主系統的 docker 網路上，主系統用 sim-camera:8554 拉流，不對外開埠 */
export const SIM_CAMERA_CONTAINER = 'syncdrive_sim_video';
const SIM_CAMERA_SOURCE = 'sim-camera:8554';
export const SIM_PORT = 4300;
export const SIM_GATE_PORT = 8080;
export const SIM_GATE_USER = 'sim';
const TARGET_ID = 'this-host';

export interface SimulatorManifest {
  version: string;
  fileName: string;
  sha256: string;
  bytes: number;
  builtAt: string;
}

export interface SimulatorStatus {
  installed: boolean;
  running: boolean;
  version: string | null;
  url: string | null;
  user: string;
}

export interface SimulatorResult {
  steps: string[];
  scan: CheckItem[];
  ok: boolean;
  status: SimulatorStatus;
}

const run = (cmd: string, args: string[], input?: string) =>
  spawnSync(cmd, args, { encoding: 'utf8', timeout: 300000, ...(input !== undefined ? { input } : {}) });

function containerState(dockerBin: string, name: string): string {
  const r = run(dockerBin, ['inspect', '-f', '{{.State.Status}}', name]);
  return r.status === 0 ? r.stdout.trim() : 'missing';
}

function installedManifest(): SimulatorManifest | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(SIM_ROOT, 'installed-manifest.json'), 'utf8')) as SimulatorManifest;
  } catch {
    return null;
  }
}

export function simulatorStatus(installRoot: string, dockerBin: string): SimulatorStatus {
  const manifest = installedManifest();
  const state = containerState(dockerBin, SIM_CONTAINER);
  return {
    installed: Boolean(manifest) || state !== 'missing',
    running: state === 'running' && containerState(dockerBin, SIM_GATE_CONTAINER) === 'running',
    version: manifest?.version ?? null,
    url: manifest ? `http://${publicHostOf(installRoot)}:${SIM_GATE_PORT}/` : null,
    user: SIM_GATE_USER,
  };
}

/** 倉庫的 simulator/latest.json：{ manifest: "<JSON 字串>", signature: "<base64>" }，簽章跟更新包同一把金鑰 */
export function parseSignedManifest(raw: string): SimulatorManifest {
  const doc = JSON.parse(raw) as { manifest?: string; signature?: string };
  if (typeof doc.manifest !== 'string' || typeof doc.signature !== 'string') throw new Error('模擬器版本資訊格式不對');
  if (!verifyManifestSignature(Buffer.from(doc.manifest, 'utf8'), Buffer.from(doc.signature, 'utf8'))) {
    throw new Error('模擬器版本資訊簽章驗證失敗');
  }
  const m = JSON.parse(doc.manifest) as SimulatorManifest;
  if (!/^syncdrive-t3-simulator-[\w.+-]+\.tar\.gz$/.test(m.fileName) || !/^[0-9a-f]{64}$/.test(m.sha256)) {
    throw new Error('模擬器版本資訊內容不對');
  }
  return m;
}

/** 啟動腳本所在的資料夾（USB）或更新器執行檔旁邊有沒有模擬器安裝包 */
function findLocalPackage(): { manifest: SimulatorManifest; file: string } | null {
  const dirs = [
    process.env.SYNCDRIVE_MEDIA_DIR,
    ...[process.env.SYNCDRIVE_SEA_WRAPPER_PATH, process.execPath].map((p) => p && path.dirname(p)),
  ]
    .filter((d): d is string => Boolean(d))
    .map((d) => path.join(d, 'simulator'));
  for (const dir of dirs) {
    const latest = path.join(dir, 'latest.json');
    if (!fs.existsSync(latest)) continue;
    const manifest = parseSignedManifest(fs.readFileSync(latest, 'utf8'));
    const file = path.join(dir, manifest.fileName);
    if (fs.existsSync(file)) return { manifest, file };
  }
  return null;
}

function sha256File(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/** 模擬器入口密碼檔：nginx 用系統 crypt()，SHA-512 crypt 由 openssl 產生 */
function htpasswdLine(user: string, password: string): string {
  const r = run('openssl', ['passwd', '-6', '-stdin'], `${password}\n`);
  const hash = (r.stdout ?? '').trim();
  if (r.status !== 0 || !hash.startsWith('$6$')) throw new Error('產生模擬器入口密碼失敗（openssl）');
  return `${user}:${hash}\n`;
}

const GATE_CONF = `# 模擬器對外入口：${SIM_GATE_PORT} 埠要密碼，通過後轉到只在主機內聽的模擬器 127.0.0.1:${SIM_PORT}。
# 模擬器只接受本機同源（Host 127.0.0.1:${SIM_PORT}），所以改寫 Host、拿掉 Origin。
worker_processes 1;
pid /tmp/nginx.pid;
events { worker_connections 256; }
http {
  access_log off;
  server {
    listen ${SIM_GATE_PORT};
    auth_basic "SyncDrive T3 Simulator";
    auth_basic_user_file /etc/nginx/sim-gate/htpasswd;
    client_max_body_size 2g;
    location / {
      proxy_pass http://127.0.0.1:${SIM_PORT};
      proxy_http_version 1.1;
      proxy_set_header Host 127.0.0.1:${SIM_PORT};
      proxy_set_header Origin "";
      proxy_set_header Connection "";
      proxy_buffering off;
      proxy_request_buffering off;
      proxy_read_timeout 1h;
      proxy_send_timeout 1h;
    }
  }
}
`;

function allowGatePort(): string | null {
  if (run('ufw', ['status']).stdout?.includes('Status: active')) {
    run('ufw', ['allow', `${SIM_GATE_PORT}/tcp`]);
    return `主機防火牆 ufw 放行 ${SIM_GATE_PORT}/tcp`;
  }
  return null;
}

/** 讓模擬器對準本機系統、取得車輛憑證，再收下主系統目前啟用中的地圖 */
async function importActiveMap(): Promise<CheckItem> {
  const call = async (pathname: string, body: unknown) => {
    const res = await fetch(`http://127.0.0.1:${SIM_PORT}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new Error(String(data.error ?? `HTTP ${res.status}`));
    return data;
  };
  try {
    await call('/api/target', { id: TARGET_ID });
    await call('/api/access/refresh', {});
    const map = await call('/api/map/refresh', { force: true });
    return { label: '模擬器圖資', ok: true, detail: `${map.displayName ?? map.mapId}（${map.stationCount ?? '?'} 站、${map.routeCount ?? '?'} 條路線）` };
  } catch (err) {
    return { label: '模擬器圖資', ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

async function waitForSimulator(timeoutMs: number): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const r = run('curl', ['-fsS', '-m', '3', '-o', '/dev/null', `http://127.0.0.1:${SIM_PORT}/api/state`]);
    if (r.status === 0) return true;
    await new Promise((res) => setTimeout(res, 2000));
  }
  return false;
}

/** 攝影機服務借用主系統影像服務的映像；設定檔（含帳密）由模擬器啟動時寫好 */
function startCamera(dockerBin: string): void {
  const product = run(dockerBin, [
    'inspect', '-f', '{{.Config.Image}} {{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}', 'syncdrive_mediamtx',
  ]);
  const [image, network] = product.stdout.trim().split(/\s+/);
  if (product.status !== 0 || !image || !network) throw new Error('找不到主系統的影像服務，無法啟動模擬攝影機');
  const r = run(dockerBin, [
    'run', '-d', '--name', SIM_CAMERA_CONTAINER, '--restart', 'unless-stopped',
    '--network', network, '--network-alias', SIM_CAMERA_SOURCE.split(':')[0],
    '-p', '127.0.0.1:18554:8554', '-p', '127.0.0.1:19997:9997',
    '-v', `${SIM_ROOT}/data/video/media/mediamtx.yml:/mediamtx.yml:ro`, image,
  ]);
  if (r.status !== 0) throw new Error(`啟動模擬攝影機失敗：${r.stderr}`);
}

export interface SimulatorPreflight {
  items: CheckItem[];
  ok: boolean;
  /** 會用哪個安裝包：隨身碟或更新倉庫 */
  source: 'usb' | 'repo' | null;
  manifest: SimulatorManifest | null;
}

/** 安裝前檢查：主系統在跑、需要的映像都在、找得到安裝包、8080 沒被別人占、磁碟夠 */
export async function simulatorPreflight(installRoot: string, dockerBin: string): Promise<SimulatorPreflight> {
  const items: CheckItem[] = [];
  const linux = process.platform === 'linux';
  items.push({ label: '作業系統', ok: linux, detail: linux ? 'Linux' : process.platform });
  const env = readEnvMap(path.join(installRoot, 'deploy', '.env'));
  const imageTag = env.get('IMAGE_TAG');
  items.push({ label: '主系統已安裝', ok: Boolean(imageTag), detail: imageTag ? `版次 ${imageTag}` : '找不到系統設定' });
  const backend = containerState(dockerBin, 'syncdrive_backend');
  items.push({ label: '後端執行中', ok: backend === 'running', detail: backend });
  for (const image of ['syncdrive-backend', 'syncdrive-web']) {
    const r = imageTag ? run(dockerBin, ['image', 'inspect', '-f', '{{.Size}}', `${image}:${imageTag}`]) : null;
    items.push({
      label: `映像 ${image}`,
      ok: r?.status === 0,
      detail: r?.status === 0 ? `${(Number(r.stdout.trim()) / 1024 ** 2).toFixed(0)} MB` : '不存在',
    });
  }

  let source: SimulatorPreflight['source'] = null;
  let manifest: SimulatorManifest | null = null;
  try {
    const local = findLocalPackage();
    if (local) {
      source = 'usb';
      manifest = local.manifest;
    } else {
      manifest = parseSignedManifest((await fetchRepoFile('simulator/latest.json')).toString('utf8'));
      source = 'repo';
    }
    items.push({
      label: '模擬器安裝包',
      ok: true,
      detail: `${source === 'usb' ? '隨身碟' : '更新倉庫'} ${manifest.version}（${(manifest.bytes / 1024 ** 2).toFixed(1)} MB）`,
    });
  } catch (err) {
    items.push({ label: '模擬器安裝包', ok: false, detail: err instanceof Error ? err.message : String(err) });
  }

  const gateOwner = containerState(dockerBin, SIM_GATE_CONTAINER);
  const busy = (run('ss', ['-H', '-ltn', `sport = :${SIM_GATE_PORT}`]).stdout ?? '').trim().length > 0;
  items.push({
    label: `入口 ${SIM_GATE_PORT} 埠`,
    ok: !busy || gateOwner === 'running',
    detail: !busy ? '可用' : gateOwner === 'running' ? '模擬器入口使用中' : '被其他程式占用',
  });

  const df = run('df', ['-kP', fs.existsSync(SIM_ROOT) ? SIM_ROOT : path.dirname(SIM_ROOT)]);
  const freeKb = Number((df.stdout ?? '').trim().split('\n').pop()?.split(/\s+/)[3] ?? 0);
  items.push({
    label: '磁碟剩餘空間',
    ok: freeKb > 1024 * 1024,
    detail: `${(freeKb / 1024 ** 2).toFixed(1)} GB（至少 1 GB）`,
  });
  return { items, ok: items.every((i) => i.ok !== false), source, manifest };
}

export async function installSimulator(opts: {
  installRoot: string;
  dockerBin: string;
  sharedPassword: string;
  /** 更新：只換程式並用目前系統版次的映像重開，連線設定、入口密碼、圖資與 data/ 都不動 */
  updateOnly?: boolean;
  onEvent?: (e: ProgressEvent) => void;
}): Promise<SimulatorResult> {
  if (process.platform !== 'linux') throw new Error('模擬器只能裝在 Linux 主機上');
  const { installRoot, dockerBin } = opts;
  const update = Boolean(opts.updateOnly);
  if (update && !installedManifest()) throw new Error('模擬器沒有安裝，請先安裝');
  const total = update ? 4 : 7;
  const steps: string[] = [];
  const emit = (stage: string, label: string, done: number) =>
    opts.onEvent?.({ type: 'progress', stage, label, done, total });
  const env = readEnvMap(path.join(installRoot, 'deploy', '.env'));
  const imageTag = env.get('IMAGE_TAG');
  if (!imageTag || containerState(dockerBin, 'syncdrive_backend') !== 'running') {
    throw new Error('主系統還沒裝好或沒在執行，先完成系統安裝');
  }

  emit('package', '取得模擬器安裝包', 0);
  const local = findLocalPackage();
  let manifest: SimulatorManifest;
  let pkgFile: string;
  if (local) {
    ({ manifest, file: pkgFile } = local);
    steps.push(`使用隨身碟裡的模擬器 ${manifest.version}`);
  } else {
    manifest = parseSignedManifest((await fetchRepoFile('simulator/latest.json')).toString('utf8'));
    pkgFile = path.join(installRoot, 'updater', 'cache', manifest.fileName);
    fs.mkdirSync(path.dirname(pkgFile), { recursive: true });
    if (!fs.existsSync(pkgFile) || sha256File(pkgFile) !== manifest.sha256) {
      fs.writeFileSync(pkgFile, await fetchRepoFile(`simulator/${manifest.fileName}`, 512 * 1024 * 1024));
    }
    steps.push(`從更新倉庫下載模擬器 ${manifest.version}`);
  }
  if (sha256File(pkgFile) !== manifest.sha256) throw new Error('模擬器安裝包檢查碼不符，檔案可能損毀');

  emit('files', '解開程式', 1);
  run(dockerBin, ['rm', '-f', SIM_CONTAINER, SIM_GATE_CONTAINER, SIM_CAMERA_CONTAINER]);
  fs.mkdirSync(SIM_ROOT, { recursive: true });
  // 重裝只換程式；data/（車輛憑證、目標、紀錄）留著。更新另外留連線設定、入口設定與執行紀錄
  const keep = update ? ['data', '.env', 'gate', '.dev'] : ['data'];
  for (const name of fs.readdirSync(SIM_ROOT)) {
    if (!keep.includes(name)) fs.rmSync(path.join(SIM_ROOT, name), { recursive: true, force: true });
  }
  const untar = run('tar', ['-xzf', pkgFile, '-C', SIM_ROOT, '--no-same-owner']);
  if (untar.status !== 0) throw new Error(`解開模擬器安裝包失敗：${untar.stderr}`);
  fs.writeFileSync(path.join(SIM_ROOT, 'installed-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  steps.push(`程式放到 ${SIM_ROOT}`);

  const gateDir = path.join(SIM_ROOT, 'gate');
  if (update) {
    run('chown', ['-R', '1000:1000', SIM_ROOT]);
  } else {
    emit('config', '設定連線本機系統', 2);
    fs.mkdirSync(path.join(SIM_ROOT, 'data'), { recursive: true });
    fs.mkdirSync(path.join(SIM_ROOT, '.dev'), { recursive: true });
    fs.writeFileSync(
      path.join(SIM_ROOT, '.env'),
      [
        '# 由安裝更新器產生；重裝模擬器會重寫',
        `EXTERNAL_USER=${env.get('EXTERNAL_AUTH_USER') ?? ''}`,
        `EXTERNAL_PASSWORD=${env.get('EXTERNAL_AUTH_PASSWORD') ?? ''}`,
        `INTERNAL_USER=${env.get('WEB_AUTH_USER') ?? ''}`,
        `INTERNAL_PASSWORD=${env.get('WEB_AUTH_PASSWORD') ?? ''}`,
        `PORT=${SIM_PORT}`,
        `SIM_TARGET=${TARGET_ID}`,
        '',
      ].join('\n'),
      { mode: 0o600 },
    );
    fs.writeFileSync(
      path.join(SIM_ROOT, 'data', 'targets.json'),
      JSON.stringify(
        {
          targets: [
            { id: TARGET_ID, label: '本機系統', host: '127.0.0.1', mqttPort: 8883, externalApiPort: 3100, internalApiPort: 80 },
          ],
        },
        null,
        1,
      ),
    );
    fs.mkdirSync(gateDir, { recursive: true });
    fs.writeFileSync(path.join(gateDir, 'nginx.conf'), GATE_CONF);
    fs.writeFileSync(path.join(gateDir, 'htpasswd'), htpasswdLine(SIM_GATE_USER, opts.sharedPassword), { mode: 0o644 });
    // 後端映像以 node（uid 1000）執行
    run('chown', ['-R', '1000:1000', SIM_ROOT]);
    steps.push('模擬器連線目標設為本機系統（MQTT 8883、對外 API 3100、內部 API 80）');
  }

  emit('start', '啟動模擬器', update ? 2 : 3);
  const simRun = run(dockerBin, [
    'run', '-d', '--name', SIM_CONTAINER, '--restart', 'unless-stopped', '--network', 'host',
    // 模擬器只從環境變數讀預設目標（.env 裡的 SIM_TARGET 不會生效），不給就連到 GCP 那台
    '-e', `SIM_TARGET=${TARGET_ID}`, '-e', `SIM_VIDEO_FIXED_SOURCE=${SIM_CAMERA_SOURCE}`,
    '-v', `${SIM_ROOT}:/sim`, '-w', '/sim', '--entrypoint', 'sh',
    `syncdrive-backend:${imageTag}`, '-c', 'node server.js 2>&1 | tee -a .dev/server.log',
  ]);
  if (simRun.status !== 0) throw new Error(`啟動模擬器失敗：${simRun.stderr}`);
  const gateRun = run(dockerBin, [
    'run', '-d', '--name', SIM_GATE_CONTAINER, '--restart', 'unless-stopped', '--network', 'host',
    '-v', `${gateDir}/nginx.conf:/etc/nginx/nginx.conf:ro`, '-v', `${gateDir}:/etc/nginx/sim-gate:ro`,
    '--entrypoint', 'nginx', `syncdrive-web:${imageTag}`, '-g', 'daemon off;',
  ]);
  if (gateRun.status !== 0) throw new Error(`啟動模擬器入口失敗：${gateRun.stderr}`);
  steps.push(`容器 ${SIM_CONTAINER}、${SIM_GATE_CONTAINER} 已啟動`);

  if (!update) {
    emit('firewall', '放行模擬器入口', 4);
    const fw = allowGatePort();
    if (fw) steps.push(fw);
  }

  emit('verify', '確認模擬器回應', update ? 3 : 5);
  const up = await waitForSimulator(90000);
  if (up) {
    startCamera(dockerBin);
    steps.push(`模擬攝影機 ${SIM_CAMERA_CONTAINER} 已啟動，主系統的影像來源填 ${SIM_CAMERA_SOURCE}`);
  }

  // 模擬器上線前要有一份本機圖資（它跑起來後不跟主系統要圖），這裡代為收一次主系統目前啟用中的地圖
  if (!update) emit('map', '收主系統圖資', 6);
  const mapItem = up && !update ? await importActiveMap() : null;
  if (mapItem?.ok) steps.push(`模擬器已收下主系統圖資：${mapItem.detail}`);
  const scan = scanSimulator(dockerBin, true);
  if (!up) scan.unshift({ label: '模擬器控制頁回應', ok: false, detail: `127.0.0.1:${SIM_PORT} 90 秒內沒有回應` });
  if (mapItem) scan.push(mapItem);
  return { steps, scan, ok: up && scan.every((i) => i.ok !== false), status: simulatorStatus(installRoot, dockerBin) };
}

export function removeSimulator(opts: {
  installRoot: string;
  dockerBin: string;
  onEvent?: (e: ProgressEvent) => void;
}): SimulatorResult {
  if (process.platform !== 'linux') throw new Error('只能在 Linux 主機上刪除模擬器');
  const steps: string[] = [];
  const emit = (stage: string, label: string, done: number) =>
    opts.onEvent?.({ type: 'progress', stage, label, done, total: 3 });
  emit('containers', '停止並移除模擬器容器', 0);
  run(opts.dockerBin, ['rm', '-f', SIM_CONTAINER, SIM_GATE_CONTAINER, SIM_CAMERA_CONTAINER]);
  steps.push(`移除容器 ${SIM_CONTAINER}、${SIM_GATE_CONTAINER}、${SIM_CAMERA_CONTAINER}`);
  emit('files', '刪除模擬器程式與資料', 1);
  removeSimulatorFiles();
  steps.push(`刪除 ${SIM_ROOT}`);
  if (run('ufw', ['status']).stdout?.includes(`${SIM_GATE_PORT}/tcp`)) {
    run('ufw', ['delete', 'allow', `${SIM_GATE_PORT}/tcp`]);
    steps.push(`主機防火牆移除 ${SIM_GATE_PORT}/tcp`);
  }
  emit('scan', '掃描殘留', 2);
  const scan = scanSimulator(opts.dockerBin, false);
  return { steps, scan, ok: scan.every((i) => i.ok !== false), status: simulatorStatus(opts.installRoot, opts.dockerBin) };
}

/** 完整清除也會呼叫：只刪資料夾（容器由完整清除一起掃掉） */
export function removeSimulatorFiles(): void {
  if (!fs.existsSync(SIM_ROOT)) return;
  for (const name of fs.readdirSync(SIM_ROOT)) fs.rmSync(path.join(SIM_ROOT, name), { recursive: true, force: true });
  if (run('mountpoint', ['-q', SIM_ROOT]).status !== 0) fs.rmSync(SIM_ROOT, { recursive: true, force: true });
}

/** expectPresent=true：裝完要都在；false：刪完要都不在 */
export function scanSimulator(dockerBin: string, expectPresent: boolean): CheckItem[] {
  const sim = containerState(dockerBin, SIM_CONTAINER);
  const gate = containerState(dockerBin, SIM_GATE_CONTAINER);
  const camera = containerState(dockerBin, SIM_CAMERA_CONTAINER);
  const dirPresent = fs.existsSync(path.join(SIM_ROOT, 'server.js'));
  const listening = (port: number) =>
    (run('ss', ['-H', '-ltn', `sport = :${port}`]).stdout ?? '').trim().length > 0;
  const want = (present: boolean) => (expectPresent ? present : !present);
  const items: CheckItem[] = [
    { label: '模擬器容器', ok: expectPresent ? sim === 'running' : sim === 'missing', detail: sim },
    { label: '模擬器入口容器', ok: expectPresent ? gate === 'running' : gate === 'missing', detail: gate },
    { label: '模擬攝影機容器', ok: expectPresent ? camera === 'running' : camera === 'missing', detail: camera },
    { label: `程式資料夾 ${SIM_ROOT}`, ok: want(dirPresent), detail: dirPresent ? '存在' : '不存在' },
    { label: `控制頁 127.0.0.1:${SIM_PORT}`, ok: want(listening(SIM_PORT)), detail: listening(SIM_PORT) ? '有在聽' : '沒在聽' },
    { label: `入口 ${SIM_GATE_PORT} 埠`, ok: want(listening(SIM_GATE_PORT)), detail: listening(SIM_GATE_PORT) ? '有在聽' : '沒在聽' },
  ];
  if (expectPresent) {
    const noAuth = run('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', '-m', '5', `http://127.0.0.1:${SIM_GATE_PORT}/`]);
    items.push({ label: '入口沒密碼會被擋', ok: noAuth.stdout === '401', detail: `HTTP ${noAuth.stdout || '無回應'}` });
  }
  return items;
}
