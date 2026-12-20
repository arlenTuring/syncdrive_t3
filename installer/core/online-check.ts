import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as zlib from 'node:zlib';
import * as http from 'node:http';
import * as https from 'node:https';
import * as net from 'node:net';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readEnvMap } from './env-file';
import type { PortProbeResult } from './port-probe';
import { DEFAULT_GCP_HOST } from './release-repo';
import { TarWriter } from './tar-writer';
import { SIM_GATE_PORT, scanSimulator, simulatorStatus } from './simulator';
import type { ProgressEvent } from './types';
import { scanWipeResidue } from './wipe';

/**
 * 上線檢查：裝好之後「馬上能登入、車輛馬上能連」要有證據，不是看容器有沒有起來。
 *
 * 外部掃描交給 GCP 主機上的探測服務（syncdrive_t3_simulator/probe）：主機自己連自己
 * 看不到雲端防火牆，只有從外面連進來才知道哪些埠真的通。探測服務只掃「連進來的那台」，
 * 所以不需要密碼，也不能被拿去掃別人。
 */

/** 外部埠探測在更新倉庫主機的更新代理上（自簽憑證） */
export const DEFAULT_PROBE_URL = `https://${DEFAULT_GCP_HOST}:9443/v1/probe`;

/** 該對外的 TCP 埠；8883 只在 MQTT_BIND=0.0.0.0 時算 */
const PUBLIC_TCP = [22, 80, 3100, 9443];
const MQTT_TLS_PORT = 8883;
/** 只能在容器網路或本機用，對外一定要關的埠 */
export const MUST_CLOSE_TCP = [1883, 3000, 5432, 6379, 8554, 8888, 8889, 9997, 2375, 2376];
const WEBRTC_UDP = 8189;

export interface CheckItem {
  label: string;
  /** true 通過、false 失敗、null 無法判斷 */
  ok: boolean | null;
  detail?: string;
}

export interface CheckSection {
  id: CheckSectionId;
  items: CheckItem[];
  /** 這一節最後一次測的時間 */
  checkedAt?: string;
}

export const CHECK_SECTION_IDS = [
  'login',
  'mqtt',
  'local-ports',
  'host-firewall',
  'external-ports',
  'simulator',
  'residue',
] as const;
export type CheckSectionId = (typeof CHECK_SECTION_IDS)[number];

export interface OnlineCheckResult {
  /** present：系統在，確認都能用；absent：系統沒裝或已刪除，反過來確認沒有殘留、連不上才算通過 */
  mode?: 'present' | 'absent';
  publicHost: string;
  loginUrl: string;
  sections: CheckSection[];
  /** 從外面連不到、要到雲端防火牆放行的埠（例：tcp:8883、udp:8189） */
  cloudFirewallNeeded: string[];
  passed: number;
  failed: number;
  checkedAt?: string;
}

export interface InstalledCredentials {
  loginUrl: string;
  /** 車輛 MQTT 入口（TLS，要客戶端憑證） */
  mqttEndpoint: string;
  partnerDocsUrl: string;
  rows: Array<{ id: string; label: string; user: string; password: string; where: string }>;
}

export function envOf(installRoot: string): Map<string, string> {
  return readEnvMap(path.join(installRoot, 'deploy', '.env'));
}

export function publicHostOf(installRoot: string): string {
  return envOf(installRoot).get('MQTT_PUBLIC_HOST') || '127.0.0.1';
}

/** 共用密碼＝更新代理密碼（UPDATE_AGENT_TOKEN），也是更新倉庫的密碼 */
export function verifySharedPassword(installRoot: string, password: string): boolean {
  const expected = envOf(installRoot).get('UPDATE_AGENT_TOKEN') ?? '';
  if (!expected || !password) return false;
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/** 管理員密碼寫死在後端程式裡：直接問正在跑的那一版，版本換了也不會對不上 */
function readFixedAdmin(dockerBin: string): { account: string; password: string } | null {
  const script =
    "for(const p of ['/app/dist/access-control/access.constants.js','/app/dist/src/access-control/access.constants.js']){" +
    "try{const c=require(p);process.stdout.write(JSON.stringify([c.FIXED_ADMIN_ACCOUNT,c.FIXED_ADMIN_PASSWORD]));process.exit(0)}catch{}}process.exit(1)";
  const r = spawnSync(dockerBin, ['exec', 'syncdrive_backend', 'node', '-e', script], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const [account, password] = JSON.parse(r.stdout) as [string, string];
  return account && password ? { account, password } : null;
}

export function readInstalledCredentials(installRoot: string, dockerBin: string): InstalledCredentials {
  const env = envOf(installRoot);
  const host = publicHostOf(installRoot);
  const admin = readFixedAdmin(dockerBin);
  const rows: InstalledCredentials['rows'] = [];
  // 前兩組是登入系統用的帳號（帳號決定角色）；後面是交給協力廠商的與內部技術文件
  if (admin) {
    rows.push({ id: 'admin', label: '系統管理員（登入系統）', user: admin.account, password: admin.password, where: `http://${host}/` });
  }
  rows.push(
    { id: 'vendor', label: '廠商帳號（登入系統）', user: env.get('VENDOR_AUTH_USER') ?? '', password: env.get('VENDOR_AUTH_PASSWORD') ?? '', where: `http://${host}/` },
    { id: 'partner', label: '協力廠商（API 與介接文件）', user: env.get('EXTERNAL_AUTH_USER') ?? '', password: env.get('EXTERNAL_AUTH_PASSWORD') ?? '', where: `http://${host}:3100/` },
    { id: 'apiKey', label: '對外 API 金鑰', user: 'x-api-key', password: env.get('VTMS_API_KEY') ?? '', where: `http://${host}:3100/` },
    { id: 'docs', label: '內部技術文件', user: env.get('WEB_AUTH_USER') ?? '', password: env.get('WEB_AUTH_PASSWORD') ?? '', where: `http://${host}/docs/` },
  );
  return {
    loginUrl: `http://${host}/`,
    mqttEndpoint: `${host}:${MQTT_TLS_PORT}`,
    partnerDocsUrl: `http://${host}:3100/docs/`,
    rows: rows.filter((r) => r.password),
  };
}

function basic(user: string, pass: string): string {
  return `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
}

async function httpStatus(url: string, init?: RequestInit): Promise<number> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
    await res.arrayBuffer();
    return res.status;
  } catch {
    return 0;
  }
}

function agentHelloStatus(port: number): Promise<number> {
  return new Promise((resolve) => {
    const req = https.get(
      { host: '127.0.0.1', port, path: '/v1/hello', rejectUnauthorized: false, timeout: 5000 },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.on('error', () => resolve(0));
    req.on('timeout', () => req.destroy());
  });
}

/** 檢查進行中，每做完一項就交給它（由 runOnlineCheck 設定） */
let itemSink: ((item: CheckItem) => void) | null = null;

/** push 時順便回報的陣列，讓畫面一項一項更新 */
function liveItems(): CheckItem[] {
  const items: CheckItem[] = [];
  items.push = (...xs: CheckItem[]) => {
    for (const x of xs) itemSink?.(x);
    return Array.prototype.push.apply(items, xs);
  };
  return items;
}

async function checkLogin(installRoot: string, dockerBin: string): Promise<CheckItem[]> {
  const env = envOf(installRoot);
  const items = liveItems();
  const front = await httpStatus('http://127.0.0.1/');
  items.push({ label: '網頁入口（80）', ok: front === 401 || front === 200, detail: `HTTP ${front || '無回應'}` });

  const admin = readFixedAdmin(dockerBin);
  const webAuth = basic(env.get('WEB_AUTH_USER') ?? '', env.get('WEB_AUTH_PASSWORD') ?? '');
  if (!admin) {
    items.push({ label: '系統管理員登入', ok: false, detail: '讀不到後端的管理員帳號' });
  } else {
    const st = await httpStatus('http://127.0.0.1/syncdrive-api/auth/login', {
      method: 'POST',
      headers: { Authorization: webAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ account_name: admin.account, password: admin.password }),
    });
    items.push({ label: `系統管理員登入（${admin.account}）`, ok: st >= 200 && st < 300, detail: `HTTP ${st || '無回應'}` });
  }

  const partner = await httpStatus('http://127.0.0.1:3100/');
  items.push({ label: '協力廠商入口（3100）', ok: partner === 401 || partner === 200, detail: `HTTP ${partner || '無回應'}` });

  const agentPort = Number(env.get('UPDATE_AGENT_PORT') || 9443);
  const agent = await agentHelloStatus(agentPort);
  items.push({ label: `更新代理（${agentPort}）`, ok: agent === 200, detail: `HTTP ${agent || '無回應'}` });
  return items;
}

interface IssuedBundle {
  ca_certificate: string;
  intermediate_certificate: string;
  clients: Array<{ vehicle_code: string; certificate: string; private_key: string }>;
}

/** 走正式流程（協力廠商帳密 → 3100 申請憑證）拿一張車輛憑證，再用它在 8883 收發一則訊息 */
async function checkMqtt(installRoot: string, dockerBin: string): Promise<CheckItem[]> {
  const env = envOf(installRoot);
  const items = liveItems();
  let bundle: IssuedBundle | null = null;
  try {
    const res = await fetch('http://127.0.0.1:3100/syncdrive-api/auth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: env.get('EXTERNAL_AUTH_USER'),
        password: env.get('EXTERNAL_AUTH_PASSWORD'),
        vehicle_codes: ['PMS99'],
        ttl_minutes: 5,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const body = (await res.json()) as { mqtt?: IssuedBundle };
    bundle = res.ok && body.mqtt?.clients?.length ? body.mqtt : null;
    items.push({ label: '申請車輛憑證（3100）', ok: Boolean(bundle), detail: `HTTP ${res.status}` });
  } catch (err) {
    items.push({ label: '申請車輛憑證（3100）', ok: false, detail: (err as Error).message });
  }

  const sh = (script: string, input?: string) =>
    spawnSync(dockerBin, ['exec', '-i', 'syncdrive_mosquitto', 'sh', '-c', script], {
      encoding: 'utf8',
      input,
      timeout: 30000,
    });

  if (bundle) {
    const client = bundle.clients[0];
    const nonce = crypto.randomBytes(6).toString('hex');
    const dir = `/tmp/installer-selftest-${nonce}`;
    // 憑證經 stdin 寫進容器，不出現在指令列
    sh(`mkdir -p ${dir}`);
    const writes = [
      sh(`cat > ${dir}/ca.crt`, bundle.ca_certificate),
      sh(`cat > ${dir}/c.crt`, `${client.certificate.trim()}\n${bundle.intermediate_certificate.trim()}\n`),
      sh(`cat > ${dir}/c.key`, client.private_key),
    ];
    const write = { status: writes.every((w) => w.status === 0) ? 0 : 1 };
    const topic = `v1/vtms/${client.vehicle_code}/installer-selftest`;
    const tls = `--cafile ${dir}/ca.crt --cert ${dir}/c.crt --key ${dir}/c.key`;
    const rt = sh(
      `mosquitto_sub -h 127.0.0.1 -p 8883 ${tls} -i sub-${nonce} -t ${topic} -C 1 -W 15 > ${dir}/out 2>&1 & ` +
        `sleep 2; mosquitto_pub -h 127.0.0.1 -p 8883 ${tls} -i pub-${nonce} -t ${topic} -m ${nonce}; ` +
        `wait; cat ${dir}/out`,
    );
    const got = (rt.stdout ?? '').trim();
    items.push({
      label: `MQTT 8883 TLS 收發（${client.vehicle_code} 憑證）`,
      ok: write.status === 0 && got === nonce,
      detail: got === nonce ? '收到自己送出的訊息' : (got || rt.stderr || '沒有收到').slice(0, 160),
    });

    const noCert = sh(`mosquitto_sub -h 127.0.0.1 -p 8883 --cafile ${dir}/ca.crt -t x -C 1 -W 4`);
    items.push({ label: 'MQTT 8883 沒有憑證必須被拒', ok: noCert.status !== 0 });
    sh(`rm -rf ${dir}`);
  }

  const anon = sh('mosquitto_sub -h 127.0.0.1 -p 1883 -t x -C 1 -W 4');
  items.push({ label: 'MQTT 1883 匿名必須被拒', ok: anon.status !== 0 });
  return items;
}

interface Listening {
  proto: 'tcp' | 'udp';
  port: number;
  addr: string;
}

function listeningSockets(): Listening[] {
  const out: Listening[] = [];
  for (const proto of ['tcp', 'udp'] as const) {
    const r = spawnSync('ss', ['-H', '-ln', proto === 'tcp' ? '-t' : '-u'], { encoding: 'utf8' });
    for (const line of (r.stdout ?? '').split('\n')) {
      const local = line.trim().split(/\s+/)[3];
      const m = local?.match(/^(.*):(\d+)$/);
      if (m) out.push({ proto, port: Number(m[2]), addr: m[1].replace(/%.*$/, '') });
    }
  }
  return out;
}

const isPublicAddr = (addr: string) => ['0.0.0.0', '*', '[::]', '::'].includes(addr);

function checkLocalPorts(expectedTcp: number[]): CheckItem[] {
  const socks = listeningSockets();
  const items: CheckItem[] = [];
  for (const port of expectedTcp) {
    const on = socks.some((s) => s.proto === 'tcp' && s.port === port && isPublicAddr(s.addr));
    items.push({ label: `tcp ${port} 對外聆聽`, ok: on });
  }
  const udp = socks.some((s) => s.proto === 'udp' && s.port === WEBRTC_UDP && isPublicAddr(s.addr));
  items.push({ label: `udp ${WEBRTC_UDP} 影像 WebRTC 對外聆聽`, ok: udp });
  for (const port of MUST_CLOSE_TCP) {
    const pub = socks.find((s) => s.proto === 'tcp' && s.port === port && isPublicAddr(s.addr));
    items.push({ label: `tcp ${port} 不可對外`, ok: !pub, detail: pub ? `聆聽在 ${pub.addr}` : undefined });
  }
  const unexpected = [
    ...new Set(
      socks
        .filter((s) => s.proto === 'tcp' && isPublicAddr(s.addr) && !expectedTcp.includes(s.port))
        .map((s) => s.port),
    ),
  ].filter((p) => !MUST_CLOSE_TCP.includes(p));
  items.push({
    label: '沒有其他對外 TCP 埠',
    ok: unexpected.length === 0,
    detail: unexpected.length ? unexpected.join(', ') : undefined,
  });
  return items;
}

function checkHostFirewall(expectedTcp: number[]): CheckItem[] {
  const r = spawnSync('ufw', ['status'], { encoding: 'utf8' });
  if (r.status !== 0) return [{ label: '主機防火牆 ufw', ok: null, detail: '這台主機沒有 ufw' }];
  const text = r.stdout ?? '';
  const active = /Status:\s*active/i.test(text);
  const items: CheckItem[] = [{ label: '主機防火牆 ufw 已啟用', ok: active }];
  for (const port of expectedTcp.filter((p) => p !== 22)) {
    items.push({ label: `ufw 放行 tcp ${port}`, ok: new RegExp(`^${port}(/tcp)?\\s+ALLOW`, 'm').test(text) });
  }
  return items;
}

type ProbeResult = PortProbeResult;

/** 探測服務在更新代理上，用自簽憑證：只拿埠的通不通，不驗憑證 */
function getProbeJson(url: string): Promise<ProbeResult> {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, { rejectUnauthorized: false, timeout: 60000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c: string) => (body += c));
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        try {
          resolve(JSON.parse(body) as ProbeResult);
        } catch (err) {
          reject(err as Error);
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('逾時')));
    req.on('error', reject);
  });
}

async function checkExternal(
  publicHost: string,
  expectedTcp: number[],
  probeUrl: string,
  absent = false,
): Promise<{ items: CheckItem[]; cloudNeeded: string[] }> {
  const ports = absent ? [...new Set([...SYSTEM_TCP, ...MUST_CLOSE_TCP])] : [...expectedTcp, ...MUST_CLOSE_TCP];
  let probe: ProbeResult;
  try {
    probe = await getProbeJson(`${probeUrl}/scan?ports=${ports.join(',')}`);
  } catch (err) {
    return {
      items: [{ label: '外部探測服務', ok: null, detail: `連不到 ${probeUrl}：${(err as Error).message}` }],
      cloudNeeded: absent ? [] : [...expectedTcp.filter((p) => p !== 22).map((p) => `tcp:${p}`), `udp:${WEBRTC_UDP}`],
    };
  }
  const items = liveItems();
  if (!absent) {
    items.push({ label: '外部看到的位址', ok: probe.ip === publicHost, detail: probe.ip === publicHost ? probe.ip : `${probe.ip}（登入網址用的是 ${publicHost}）` });
  }
  const cloudNeeded: string[] = [];
  for (const r of probe.results) {
    const shouldOpen = !absent && expectedTcp.includes(r.port);
    const ok = shouldOpen ? r.state === 'open' : r.state !== 'open';
    if (shouldOpen && r.state !== 'open') cloudNeeded.push(`tcp:${r.port}`);
    items.push({
      label: shouldOpen ? `外部連得到 tcp ${r.port}` : `外部連不到 tcp ${r.port}`,
      ok,
      detail: [r.state === 'open' ? '通' : r.state === 'closed' ? '拒絕' : '被擋', r.detail].filter(Boolean).join('　'),
    });
  }
  // UDP 從外面驗不了（沒有回應不代表被擋），列成一定要在雲端防火牆放行
  if (!absent) cloudNeeded.push(`udp:${WEBRTC_UDP}`);
  return { items, cloudNeeded };
}

/** 系統裝好後才有的埠（tcp）；系統不在時這些都不該有人聽、外面也不該連得到 */
const SYSTEM_TCP = [80, 1883, 3100, 5432, 6379, 8080, 8883, 9443];

function tcpAnswers(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.connect({ host: '127.0.0.1', port, timeout: 3000 });
    sock.once('connect', () => {
      sock.destroy();
      resolve(true);
    });
    sock.once('error', () => resolve(false));
    sock.once('timeout', () => {
      sock.destroy();
      resolve(false);
    });
  });
}

const noAnswer = (st: number) => ({ ok: st === 0, detail: st ? `HTTP ${st}` : '無回應' });

async function checkLoginAbsent(): Promise<CheckItem[]> {
  const login = await httpStatus('http://127.0.0.1/syncdrive-api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  return [
    { label: '網頁入口（80）沒有回應', ...noAnswer(await httpStatus('http://127.0.0.1/')) },
    { label: '登入介面沒有回應', ...noAnswer(login) },
    { label: '協力廠商入口（3100）沒有回應', ...noAnswer(await httpStatus('http://127.0.0.1:3100/')) },
    { label: '更新代理（9443）沒有回應', ...noAnswer(await agentHelloStatus(9443)) },
  ];
}

async function checkMqttAbsent(): Promise<CheckItem[]> {
  const items: CheckItem[] = [];
  for (const port of [MQTT_TLS_PORT, 1883]) {
    const on = await tcpAnswers(port);
    items.push({ label: `MQTT ${port} 連不上`, ok: !on, detail: on ? '還有程式在聽' : '拒絕連線' });
  }
  return items;
}

function checkLocalPortsAbsent(): CheckItem[] {
  const socks = listeningSockets();
  const items: CheckItem[] = SYSTEM_TCP.map((port) => {
    const s = socks.find((x) => x.proto === 'tcp' && x.port === port);
    return { label: `tcp ${port} 沒有程式在聽`, ok: !s, detail: s ? `聆聽在 ${s.addr}` : undefined };
  });
  const udp = socks.find((x) => x.proto === 'udp' && x.port === WEBRTC_UDP);
  items.push({ label: `udp ${WEBRTC_UDP} 沒有程式在聽`, ok: !udp, detail: udp ? `聆聽在 ${udp.addr}` : undefined });
  return items;
}

function checkHostFirewallAbsent(): CheckItem[] {
  const r = spawnSync('ufw', ['status'], { encoding: 'utf8' });
  if (r.status !== 0) return [{ label: '主機防火牆 ufw', ok: null, detail: '這台主機沒有 ufw' }];
  const text = r.stdout ?? '';
  return [...SYSTEM_TCP, WEBRTC_UDP].map((port) => {
    const allowed = new RegExp(`^${port}(/(tcp|udp))?\\s+ALLOW`, 'm').test(text);
    return { label: `ufw 沒有放行 ${port}`, ok: !allowed, detail: allowed ? '還有放行規則' : undefined };
  });
}

/** 系統不在時結果不能寫進安裝目錄（寫了就變成殘留），改放更新器自己的資料夾 */
function lastCheckFile(installRoot: string): string {
  return envOf(installRoot).get('IMAGE_TAG')
    ? path.join(installRoot, 'updater', 'online-check.json')
    : path.join(os.homedir(), '.syncdrive', 'online-check.json');
}

/** 上一次的檢查結果（分項重測時保留沒重測的那幾節） */
export function readLastOnlineCheck(installRoot: string): OnlineCheckResult | null {
  try {
    return JSON.parse(fs.readFileSync(lastCheckFile(installRoot), 'utf8')) as OnlineCheckResult;
  } catch {
    return null;
  }
}

export async function runOnlineCheck(opts: {
  installRoot: string;
  dockerBin: string;
  probeUrl?: string;
  /** 只測這幾節；不給就全部 */
  only?: CheckSectionId[];
  onEvent?: (e: ProgressEvent) => void;
}): Promise<OnlineCheckResult> {
  const env = envOf(opts.installRoot);
  const publicHost = publicHostOf(opts.installRoot);
  const agentPort = Number(env.get('UPDATE_AGENT_PORT') || 9443);
  const sim = simulatorStatus(opts.installRoot, opts.dockerBin);
  const expectedTcp = [
    ...PUBLIC_TCP.map((p) => (p === 9443 ? agentPort : p)),
    ...(env.get('MQTT_BIND') === '0.0.0.0' ? [MQTT_TLS_PORT] : []),
    ...(sim.installed ? [SIM_GATE_PORT] : []),
  ];
  const absent = !env.get('IMAGE_TAG');
  const mode = absent ? 'absent' : 'present';
  // 系統不在：不測模擬器，改掃殘留；系統在：不掃殘留
  const applies = (id: CheckSectionId) =>
    absent ? id !== 'simulator' : id !== 'residue' && (id !== 'simulator' || sim.installed);
  const wanted = (opts.only?.length ? opts.only : [...CHECK_SECTION_IDS]).filter(applies);
  const now = new Date().toISOString();
  const fresh = new Map<CheckSectionId, CheckSection>();
  let cloudNeeded: string[] | null = null;
  for (const [i, id] of wanted.entries()) {
    const step = { type: 'progress', stage: id, label: SECTION_LABELS[id], done: i, total: wanted.length } as const;
    opts.onEvent?.(step);
    let sent = 0;
    itemSink = (item) => {
      sent += 1;
      opts.onEvent?.({ ...step, item });
    };
    let items: CheckItem[];
    if (id === 'login') items = absent ? await checkLoginAbsent() : await checkLogin(opts.installRoot, opts.dockerBin);
    else if (id === 'mqtt') items = absent ? await checkMqttAbsent() : await checkMqtt(opts.installRoot, opts.dockerBin);
    else if (id === 'local-ports') items = absent ? checkLocalPortsAbsent() : checkLocalPorts(expectedTcp);
    else if (id === 'host-firewall') items = absent ? checkHostFirewallAbsent() : checkHostFirewall(expectedTcp);
    else if (id === 'simulator') items = scanSimulator(opts.dockerBin, true);
    else if (id === 'residue') {
      items = scanWipeResidue({ installRoot: opts.installRoot, dockerBin: opts.dockerBin, updaterRunning: true });
    }
    else {
      const ext = await checkExternal(
        publicHost,
        expectedTcp,
        opts.probeUrl ?? process.env.SYNCDRIVE_PROBE_URL ?? DEFAULT_PROBE_URL,
        absent,
      );
      items = ext.items;
      cloudNeeded = ext.cloudNeeded;
    }
    itemSink = null;
    // 沒有逐項回報的節（一次算完的）在這裡補送
    for (const item of items.slice(sent)) opts.onEvent?.({ ...step, item });
    // 換回一般陣列：自訂 push 的陣列不能傳給主執行緒（structured clone）
    fresh.set(id, { id, items: [...items], checkedAt: now });
  }

  // 沒重測的節沿用上一次（同一種模式才沿用）；不適用的節拿掉
  const lastAny = opts.only?.length ? readLastOnlineCheck(opts.installRoot) : null;
  const last = lastAny && (lastAny.mode ?? 'present') === mode ? lastAny : null;
  const sections = CHECK_SECTION_IDS.flatMap((id) => {
    const s = fresh.get(id) ?? last?.sections.find((x) => x.id === id);
    return s && applies(id) ? [s] : [];
  });
  const all = sections.flatMap((s) => s.items);
  const result: OnlineCheckResult = {
    mode,
    publicHost,
    loginUrl: `http://${publicHost}/`,
    sections,
    cloudFirewallNeeded: cloudNeeded ?? last?.cloudFirewallNeeded ?? [],
    passed: all.filter((i) => i.ok === true).length,
    failed: all.filter((i) => i.ok === false).length,
    checkedAt: now,
  };
  try {
    const file = lastCheckFile(opts.installRoot);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(result, null, 1) + '\n');
  } catch {
    // 沒有寫入權限（開發機）時只回傳不存檔
  }
  return result;
}

const SECTION_LABELS: Record<CheckSectionId, string> = {
  login: '登入檢查',
  mqtt: 'MQTT 實測',
  'local-ports': '本機埠掃描',
  'host-firewall': '主機防火牆',
  'external-ports': '外部埠掃描',
  simulator: '模擬器',
  residue: '殘留掃描',
};

/** GCP 主機的對外 IP：網卡上只看得到內網 IP，要問 metadata；不在 GCP 回空字串 */
export function detectCloudPublicIp(): string {
  const r = spawnSync(
    'curl',
    [
      '-fsS', '-m', '2', '-H', 'Metadata-Flavor: Google',
      'http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip',
    ],
    { encoding: 'utf8' },
  );
  const ip = (r.stdout ?? '').trim();
  return r.status === 0 && /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? ip : '';
}

export const __test = { isPublicAddr };

export const DELIVERY_TTL_DAYS = 7;

/**
 * 連線資料包：交給協力廠商或車端廠商的一包檔案（tar.gz）。
 * 走正式流程向 3100 申請：API 金鑰＋每台車的 MQTT 客戶端憑證，7 天有效；到期前對方用帳密自己換發。
 * 不含我方的管理員與內部網頁帳密。
 */
export async function buildDeliveryPackage(installRoot: string): Promise<{ fileName: string; content: Buffer }> {
  const env = envOf(installRoot);
  const host = publicHostOf(installRoot);
  const user = env.get('EXTERNAL_AUTH_USER') ?? '';
  const pass = env.get('EXTERNAL_AUTH_PASSWORD') ?? '';
  const res = await fetch('http://127.0.0.1:3100/syncdrive-api/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: user, password: pass, ttl_minutes: DELIVERY_TTL_DAYS * 24 * 60 }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`申請憑證失敗（HTTP ${res.status}）`);
  const issued = (await res.json()) as { api_key: string; expires_at: number; mqtt: IssuedBundle & { port?: number } };
  const mqttPort = issued.mqtt.port ?? MQTT_TLS_PORT;
  const expires = new Date(issued.expires_at).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const root = `syncdrive-t3-連線資料-${host}-${stamp}`;
  const codes = issued.mqtt.clients.map((c) => c.vehicle_code);
  const sample = codes[0] ?? 'PMS01';

  const readme = `# SyncDrive T3 連線資料（${host}）

憑證與金鑰有效到：${expires}（${DELIVERY_TTL_DAYS} 天）。到期前請用下面的帳密自己重新申請。
這包含有密碼與私鑰，只交給需要的人。

## 網址與帳密

| 用途 | 網址 | 帳號 | 密碼 |
|---|---|---|---|
| 協力廠商入口 | http://${host}:3100/ | ${user} | ${pass} |
| 介接文件 | http://${host}:3100/docs/ | 同上 | 同上 |

## 對外 API

- 每次呼叫帶標頭 \`x-api-key: ${issued.api_key}\`
- 重新申請金鑰與憑證（回應裡有新的 api_key 和每台車的 MQTT 憑證）：

\`\`\`
curl -X POST http://${host}:3100/syncdrive-api/auth/token \\
  -H 'Content-Type: application/json' \\
  -d '{"username":"${user}","password":"${pass}","ttl_minutes":1440}'
\`\`\`

## MQTT 車輛連線

- 主機 \`${host}\`，埠 \`${mqttPort}\`，TLS，一定要用客戶端憑證（沒有憑證會被拒）
- 信任的 CA：\`ca.crt\`
- 每台車一個資料夾 \`vehicles/<車號>/\`：\`client.crt\`（已含中介憑證）、\`client.key\`
- 憑證的身分就是車號，只能讀寫 \`v1/vtms/<車號>/...\` 自己的主題，另外可以訂閱 \`v1/vtms/all/#\`
- 本包車號：${codes.join('、')}

連線測試（以 ${sample} 為例）：

\`\`\`
mosquitto_sub -h ${host} -p ${mqttPort} --cafile ca.crt \\
  --cert vehicles/${sample}/client.crt --key vehicles/${sample}/client.key \\
  -t 'v1/vtms/${sample}/#' -v
\`\`\`
`;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'syncdrive-delivery-'));
  try {
    const tarPath = path.join(tmp, 'pkg.tar');
    const tar = new TarWriter(tarPath);
    tar.addBuffer(`${root}/連線說明.md`, Buffer.from(readme));
    tar.addBuffer(`${root}/ca.crt`, Buffer.from(issued.mqtt.ca_certificate));
    tar.addBuffer(`${root}/intermediate.crt`, Buffer.from(issued.mqtt.intermediate_certificate));
    for (const c of issued.mqtt.clients) {
      const chain = `${c.certificate.trim()}\n${issued.mqtt.intermediate_certificate.trim()}\n`;
      tar.addBuffer(`${root}/vehicles/${c.vehicle_code}/client.crt`, Buffer.from(chain));
      tar.addBuffer(`${root}/vehicles/${c.vehicle_code}/client.key`, Buffer.from(c.private_key), { mode: 0o600 });
    }
    tar.close();
    return { fileName: `${root}.tar.gz`, content: zlib.gzipSync(fs.readFileSync(tarPath)) };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
