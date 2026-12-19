import { execFileSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export interface TlsMaterial {
  keyPem: string;
  certPem: string;
  fingerprint256: string;
  keyPath: string;
  certPath: string;
}

export function computeCertFingerprint256(certPemOrDer: string | Buffer): string {
  const x509 = new crypto.X509Certificate(certPemOrDer);
  return x509.fingerprint256;
}

export function ensureAgentTlsCert(opts?: {
  tlsDir?: string;
  installRoot?: string;
  forceRegenerate?: boolean;
}): TlsMaterial {
  const installRoot = opts?.installRoot ?? process.env.SYNCDRIVE_INSTALL_DIR ?? '/opt/syncdrive_t3';
  const tlsDir = opts?.tlsDir ?? path.join(installRoot, 'updater', 'tls');
  fs.mkdirSync(tlsDir, { recursive: true, mode: 0o700 });

  const keyPath = path.join(tlsDir, 'server.key');
  const certPath = path.join(tlsDir, 'server.crt');

  const readPem = (p: string) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '');
  // 剛產生就斷電，檔案可能是空的：讀到不完整的就重新產生，不要讓代理一直起不來
  if (!opts?.forceRegenerate && readPem(keyPath).includes('-----BEGIN') && readPem(certPath).includes('-----BEGIN')) {
    const keyPem = fs.readFileSync(keyPath, 'utf8');
    const certPem = fs.readFileSync(certPath, 'utf8');
    return {
      keyPem,
      certPem,
      fingerprint256: computeCertFingerprint256(certPem),
      keyPath,
      certPath,
    };
  }

  const hostname = os.hostname() || 'syncdrive-agent';
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-sha256',
      '-days',
      '3650',
      '-nodes',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-subj',
      `/CN=${hostname}/O=SyncDrive-T3-Update-Agent`,
    ],
    { stdio: 'ignore' },
  );
  try {
    fs.chmodSync(keyPath, 0o600);
    fs.chmodSync(certPath, 0o644);
  } catch {
    // ignore
  }
  for (const p of [keyPath, certPath]) {
    const fd = fs.openSync(p, 'r');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
  }

  const keyPem = fs.readFileSync(keyPath, 'utf8');
  const certPem = fs.readFileSync(certPath, 'utf8');
  return {
    keyPem,
    certPem,
    fingerprint256: computeCertFingerprint256(certPem),
    keyPath,
    certPath,
  };
}

export interface KnownHostRecord {
  fingerprint256: string;
  hostname: string;
  trustedAt: string;
}

export function defaultKnownHostsPath(): string {
  return (
    process.env.SYNCDRIVE_KNOWN_HOSTS_PATH ||
    path.join(os.homedir(), '.syncdrive', 'known_hosts.json')
  );
}

export class KnownHostsStore {
  private readonly filePath: string;

  constructor(filePath = defaultKnownHostsPath()) {
    this.filePath = filePath;
  }

  private readAll(): Record<string, KnownHostRecord> {
    if (!fs.existsSync(this.filePath)) return {};
    try {
      return JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Record<string, KnownHostRecord>;
    } catch {
      return {};
    }
  }

  private writeAll(data: Record<string, KnownHostRecord>): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
    fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // ignore
    }
  }

  check(
    host: string,
    port: number,
    actualFingerprint256: string,
  ): { status: 'trusted' } | { status: 'unknown' } | { status: 'mismatch'; expected: string } {
    const key = `${host.trim().toLowerCase()}:${port}`;
    const all = this.readAll();
    const saved = all[key];
    if (!saved) {
      return { status: 'unknown' };
    }
    if (saved.fingerprint256.toUpperCase() === actualFingerprint256.toUpperCase()) {
      return { status: 'trusted' };
    }
    return { status: 'mismatch', expected: saved.fingerprint256 };
  }

  trust(host: string, port: number, fingerprint256: string, hostname: string): void {
    const key = `${host.trim().toLowerCase()}:${port}`;
    const all = this.readAll();
    all[key] = {
      fingerprint256: fingerprint256.toUpperCase(),
      hostname,
      trustedAt: new Date().toISOString(),
    };
    this.writeAll(all);
  }
}
