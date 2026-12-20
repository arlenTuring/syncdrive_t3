import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

export function parseEnvFile(content: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = rawLine.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = rawLine.slice(0, eqIdx).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    const val = rawLine.slice(eqIdx + 1).trim();
    map.set(key, val);
  }
  return map;
}

export function readEnvMap(filePath: string): Map<string, string> {
  if (!fs.existsSync(filePath)) return new Map();
  return parseEnvFile(fs.readFileSync(filePath, 'utf8'));
}

export function generateRandomToken(byteLength = 24): string {
  return crypto.randomBytes(byteLength).toString('hex');
}

export function upsertEnvValues(filePath: string, updates: Record<string, string>): void {
  const existingText = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  const lines = existingText ? existingText.split(/\r?\n/) : [];
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  const remaining = new Map(Object.entries(updates));
  const nextLines = lines.map((line) => {
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0 || line.trim().startsWith('#')) return line;
    const key = line.slice(0, eqIdx).trim();
    if (remaining.has(key)) {
      const nextVal = remaining.get(key)!;
      remaining.delete(key);
      return `${key}=${nextVal}`;
    }
    return line;
  });

  for (const [k, v] of remaining.entries()) {
    nextLines.push(`${k}=${v}`);
  }

  fs.writeFileSync(filePath, nextLines.join('\n') + '\n', { mode: 0o600 });
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // ignore on filesystems without chmod
  }
}

/**
 * §5.5 第 3 步：.env.example 有新鍵、.env 沒有的，只補新鍵，不動舊值。
 * 同時確保 UPDATE_AGENT_PORT 與 UPDATE_AGENT_TOKEN 已就緒，並更新 IMAGE_TAG。
 */
export function mergeEnvExamplePreservingExisting(args: {
  envPath: string;
  envExamplePath: string;
  newImageTag: string;
  /** 共用密碼：沒有既有金鑰時優先用它，不另外產生 */
  preferredAgentToken?: string;
}): { addedKeys: string[]; agentToken: string; createdNewToken: boolean } {
  const existingMap = readEnvMap(args.envPath);
  const exampleMap = readEnvMap(args.envExamplePath);

  const additions: Record<string, string> = {};
  const addedKeys: string[] = [];

  for (const [k, exampleVal] of exampleMap.entries()) {
    if (!existingMap.has(k)) {
      additions[k] = exampleVal;
      addedKeys.push(k);
    }
  }

  // 若補進來或既有的影像內部密鑰為空，自動補隨機密鑰（不覆寫既有非空值）
  for (const secretKey of [
    'VIDEO_MEDIAMTX_PASSWORD',
    'VIDEO_PUBLISH_PASSWORD',
    'VIDEO_HOOK_SECRET',
  ]) {
    const cur = existingMap.get(secretKey) ?? additions[secretKey] ?? '';
    if (!cur) {
      additions[secretKey] = generateRandomToken(18);
    }
  }
  if (!(existingMap.get('VIDEO_SECRET_KEY') ?? additions.VIDEO_SECRET_KEY ?? '')) {
    additions.VIDEO_SECRET_KEY = generateRandomToken(32);
  }

  if (!existingMap.has('UPDATE_AGENT_PORT') && !additions.UPDATE_AGENT_PORT) {
    additions.UPDATE_AGENT_PORT = '9443';
    addedKeys.push('UPDATE_AGENT_PORT');
  }

  let agentToken = existingMap.get('UPDATE_AGENT_TOKEN') ?? '';
  let createdNewToken = false;
  if (!agentToken) {
    const preAgentTokenFile = path.resolve(path.dirname(args.envPath), '..', 'updater', 'agent-token');
    agentToken = args.preferredAgentToken?.trim() ?? '';
    if (!agentToken && fs.existsSync(preAgentTokenFile)) {
      agentToken = fs.readFileSync(preAgentTokenFile, 'utf8').trim();
    }
    if (!agentToken) {
      agentToken = generateRandomToken(24);
    }
    additions.UPDATE_AGENT_TOKEN = agentToken;
    addedKeys.push('UPDATE_AGENT_TOKEN');
    createdNewToken = true;
  }

  additions.IMAGE_TAG = args.newImageTag;
  additions.DB_SYNCHRONIZE = 'false';

  upsertEnvValues(args.envPath, additions);

  return { addedKeys, agentToken, createdNewToken };
}
