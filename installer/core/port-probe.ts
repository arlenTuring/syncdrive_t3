import * as net from 'node:net';
import * as tls from 'node:tls';

/**
 * 外部埠探測（系統檢查的「外部掃描」）：由更新倉庫主機的更新代理提供（GET /v1/probe/scan）。
 * 主機自己連自己看不到雲端防火牆，只有從外面連進來才知道哪些埠真的通。
 * 只掃連進來的那台（來源 IP），所以不需要密碼，也不能被拿去掃別人。
 */
export interface PortProbeResult {
  ip: string;
  results: Array<{ port: number; state: 'open' | 'closed' | 'filtered'; detail?: string }>;
}

export const PROBE_MAX_PORTS = 32;

function tcpState(host: string, port: number): Promise<'open' | 'closed' | 'filtered'> {
  return new Promise((resolve) => {
    const s = net.connect({ host, port, timeout: 3000 });
    s.once('connect', () => {
      s.destroy();
      resolve('open');
    });
    s.once('timeout', () => {
      s.destroy();
      resolve('filtered');
    });
    s.once('error', (e: NodeJS.ErrnoException) => resolve(e.code === 'ECONNREFUSED' ? 'closed' : 'filtered'));
  });
}

/** 8883、9443 是 TLS：順便看伺服器憑證的 SAN 有沒有對外位址（車端靠它驗證主機） */
function tlsSan(host: string, port: number): Promise<string | undefined> {
  return new Promise((resolve) => {
    const s = tls.connect({ host, port, rejectUnauthorized: false, timeout: 5000 });
    s.once('secureConnect', () => {
      const san = s.getPeerCertificate()?.subjectaltname;
      s.destroy();
      resolve(san ? `憑證 ${san}` : undefined);
    });
    s.once('error', () => resolve(undefined));
    s.once('timeout', () => {
      s.destroy();
      resolve(undefined);
    });
  });
}

/** 解析 ?ports=；不合法回 null */
export function parseProbePorts(raw: string | null): number[] | null {
  const ports = [...new Set((raw ?? '').split(',').map(Number))].filter((p) => Number.isInteger(p) && p > 0 && p < 65536);
  return ports.length && ports.length <= PROBE_MAX_PORTS ? ports : null;
}

export async function probePorts(ip: string, ports: number[]): Promise<PortProbeResult> {
  const results = await Promise.all(
    ports.map(async (port) => {
      const state = await tcpState(ip, port);
      const detail = state === 'open' && (port === 8883 || port === 9443) ? await tlsSan(ip, port) : undefined;
      return { port, state, ...(detail ? { detail } : {}) };
    }),
  );
  return { ip, results };
}
