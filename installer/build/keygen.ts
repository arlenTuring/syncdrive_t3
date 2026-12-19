import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  DEFAULT_SIGNING_KEY_PATH,
  DEFAULT_SIGNING_PUB_PATH,
  ensureReleaseSigningKeypair,
} from '../core/signing';

const pubModulePath = path.resolve(__dirname, '../core/release-public-key.ts');
const { publicKeyPem, created } = ensureReleaseSigningKeypair();

const moduleSource = `export const RELEASE_SIGNING_PUBLIC_KEY_PEM = \`${publicKeyPem.trim()}\n\`;\n`;
fs.writeFileSync(pubModulePath, moduleSource, 'utf8');

console.log(
  created
    ? `✓ 已產生新的 Ed25519 簽章私鑰：${DEFAULT_SIGNING_KEY_PATH}（0600）`
    : `✓ 已載入既有 Ed25519 簽章私鑰：${DEFAULT_SIGNING_KEY_PATH}`,
);
console.log(`✓ 公鑰已同步至：${DEFAULT_SIGNING_PUB_PATH} 與 installer/core/release-public-key.ts`);
