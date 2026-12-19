import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const SECRET_PATTERNS: RegExp[] = [
  /((?:PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY)\s*[=:]\s*)([^\s"'&]+)/gi,
  /(Authorization:\s*Bearer\s+)([^\s"']+)/gi,
  /(x-api-key:\s*)([^\s"']+)/gi,
  /(-u\s+[^:\s]+:)([^\s"']+)/gi,
];

export function redactSecrets(input: string): string {
  let out = input;
  for (const pat of SECRET_PATTERNS) {
    out = out.replace(pat, '$1[REDACTED]');
  }
  return out;
}

function formatLogFileTimestamp(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

export class UpdaterLogger {
  public readonly logPath: string;
  public readonly secondaryLogPath: string | null;

  constructor(opts?: { installRoot?: string; mirrorToOperatorHome?: boolean; prefix?: string }) {
    const ts = formatLogFileTimestamp();
    const fileName = `${opts?.prefix ? `${opts.prefix}-` : ''}${ts}.log`;
    const installRoot = opts?.installRoot ?? '/opt/syncdrive_t3';

    let primaryDir = path.join(installRoot, 'updater', 'logs');
    try {
      fs.mkdirSync(primaryDir, { recursive: true });
    } catch {
      primaryDir = path.join(os.homedir(), '.syncdrive', 'logs');
      fs.mkdirSync(primaryDir, { recursive: true });
    }
    this.logPath = path.join(primaryDir, fileName);

    if (opts?.mirrorToOperatorHome) {
      const homeLogs = path.join(os.homedir(), '.syncdrive', 'logs');
      fs.mkdirSync(homeLogs, { recursive: true });
      const candidate = path.join(homeLogs, fileName);
      this.secondaryLogPath = candidate !== this.logPath ? candidate : null;
    } else {
      this.secondaryLogPath = null;
    }

    this.writeRaw(`# SyncDrive T3 安裝更新器執行紀錄 (${new Date().toISOString()})\n`);
  }

  private writeRaw(line: string): void {
    const safe = redactSecrets(line);
    fs.appendFileSync(this.logPath, safe, 'utf8');
    if (this.secondaryLogPath) {
      try {
        fs.appendFileSync(this.secondaryLogPath, safe, 'utf8');
      } catch {
        // ignore secondary log mirror failure
      }
    }
  }

  info(message: string): void {
    this.writeRaw(`[${new Date().toISOString()}] INFO  ${message}\n`);
  }

  warn(message: string): void {
    this.writeRaw(`[${new Date().toISOString()}] WARN  ${message}\n`);
  }

  error(message: string): void {
    this.writeRaw(`[${new Date().toISOString()}] ERROR ${message}\n`);
  }

  stageStart(stage: string, label: string): number {
    const started = Date.now();
    this.writeRaw(`\n[${new Date(started).toISOString()}] >>> 階段開始 [${stage}] ${label}\n`);
    return started;
  }

  stageEnd(stage: string, startedMs: number, status: 'OK' | 'FAIL', detail?: string): void {
    const elapsedSec = ((Date.now() - startedMs) / 1000).toFixed(2);
    this.writeRaw(
      `[${new Date().toISOString()}] <<< 階段結束 [${stage}] ${status} (${elapsedSec}s)${detail ? ` — ${detail}` : ''}\n`,
    );
  }

  recordCommand(cmd: string, exitCode: number, output?: string): void {
    this.writeRaw(
      `[${new Date().toISOString()}] CMD (exit=${exitCode}) $ ${cmd}\n` +
        (output && output.trim() ? `${output.trimEnd()}\n` : ''),
    );
  }

  readAll(): string {
    return fs.existsSync(this.logPath) ? fs.readFileSync(this.logPath, 'utf8') : '';
  }
}
