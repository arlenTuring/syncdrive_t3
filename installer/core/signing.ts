import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { RELEASE_SIGNING_PUBLIC_KEY_PEM } from './release-public-key';

export const DEFAULT_SIGNING_KEY_PATH = path.join(os.homedir(), '.syncdrive', 'release-signing.key');
export const DEFAULT_SIGNING_PUB_PATH = path.join(os.homedir(), '.syncdrive', 'release-signing.pub');

export function signManifestBytes(manifestBytes: Buffer, privateKeyPem: string): Buffer {
  const privateKey = crypto.createPrivateKey(privateKeyPem);
  const sig = crypto.sign(null, manifestBytes, privateKey);
  return Buffer.from(`${sig.toString('base64')}\n`, 'utf8');
}

export function verifyManifestSignature(
  manifestBytes: Buffer,
  signatureFileBytes: Buffer,
  publicKeyPem: string = RELEASE_SIGNING_PUBLIC_KEY_PEM,
): boolean {
  const b64 = signatureFileBytes.toString('utf8').trim();
  if (!b64) return false;
  try {
    const sigBuf = Buffer.from(b64, 'base64');
    if (sigBuf.length !== 64) return false;
    const pubKey = crypto.createPublicKey(publicKeyPem);
    return crypto.verify(null, manifestBytes, pubKey, sigBuf);
  } catch {
    return false;
  }
}

export function derivePublicKeyPem(privateKeyPem: string): string {
  const priv = crypto.createPrivateKey(privateKeyPem);
  const pub = crypto.createPublicKey(priv);
  return pub.export({ type: 'spki', format: 'pem' }).toString();
}

export function ensureReleaseSigningKeypair(
  privateKeyPath = DEFAULT_SIGNING_KEY_PATH,
  publicKeyPath = DEFAULT_SIGNING_PUB_PATH,
): { privateKeyPem: string; publicKeyPem: string; created: boolean } {
  const dir = path.dirname(privateKeyPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  if (fs.existsSync(privateKeyPath)) {
    const privateKeyPem = fs.readFileSync(privateKeyPath, 'utf8');
    const publicKeyPem = derivePublicKeyPem(privateKeyPem);
    fs.writeFileSync(publicKeyPath, publicKeyPem, { mode: 0o644 });
    return { privateKeyPem, publicKeyPem, created: false };
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  fs.writeFileSync(privateKeyPath, privateKey, { mode: 0o600 });
  fs.chmodSync(privateKeyPath, 0o600);
  fs.writeFileSync(publicKeyPath, publicKey, { mode: 0o644 });
  return { privateKeyPem: privateKey, publicKeyPem: publicKey, created: true };
}
