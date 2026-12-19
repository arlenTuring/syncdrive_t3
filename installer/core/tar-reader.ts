import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface TarEntryMeta {
  path: string;
  size: number;
  dataOffset: number;
  mode: number;
}

function readCString(buf: Buffer, start: number, maxLen: number): string {
  let end = start;
  const limit = start + maxLen;
  while (end < limit && buf[end] !== 0) end += 1;
  return buf.subarray(start, end).toString('utf8');
}

function parseOctalOrBase256(buf: Buffer, offset: number, length: number): number {
  if ((buf[offset] & 0x80) !== 0) {
    let val = 0n;
    for (let i = 1; i < length; i += 1) {
      val = (val << 8n) | BigInt(buf[offset + i]);
    }
    if (offset === 124 && (buf[offset] & 0xff) === 0x80) {
      val = (BigInt(buf[offset] & 0x7f) << BigInt((length - 1) * 8)) | val;
    }
    return Number(val);
  }
  const str = readCString(buf, offset, length).trim();
  return str ? parseInt(str, 8) : 0;
}

function verifyHeaderChecksum(header: Buffer): boolean {
  const stored = parseOctalOrBase256(header, 148, 8);
  let unsignedSum = 0;
  let signedSum = 0;
  for (let i = 0; i < 512; i += 1) {
    const b = i >= 148 && i < 156 ? 0x20 : header[i];
    unsignedSum += b;
    signedSum += b > 127 ? b - 256 : b;
  }
  return stored === unsignedSum || stored === signedSum;
}

function isZeroBlock(buf: Buffer): boolean {
  for (let i = 0; i < 512; i += 1) {
    if (buf[i] !== 0) return false;
  }
  return true;
}

function parsePaxRecords(payload: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let idx = 0;
  while (idx < payload.length) {
    let sp = idx;
    while (sp < payload.length && payload[sp] !== 0x20) sp += 1;
    if (sp >= payload.length) break;
    const len = parseInt(payload.subarray(idx, sp).toString('ascii'), 10);
    if (!Number.isFinite(len) || len <= 0 || idx + len > payload.length) break;
    const record = payload.subarray(sp + 1, idx + len).toString('utf8').replace(/\n$/, '');
    const eq = record.indexOf('=');
    if (eq > 0) {
      out[record.slice(0, eq)] = record.slice(eq + 1);
    }
    idx += len;
  }
  return out;
}

function align512(n: number): number {
  const rem = n % 512;
  return rem === 0 ? n : n + (512 - rem);
}

export class TarIndex {
  private readonly entries = new Map<string, TarEntryMeta>();
  public readonly fileSize: number;

  private constructor(
    public readonly tarPath: string,
    fileSize: number,
    list: TarEntryMeta[],
  ) {
    this.fileSize = fileSize;
    for (const item of list) {
      this.entries.set(item.path, item);
    }
  }

  static open(tarPath: string): TarIndex {
    const st = fs.statSync(tarPath);
    const fd = fs.openSync(tarPath, 'r');
    const header = Buffer.allocUnsafe(512);
    const list: TarEntryMeta[] = [];
    let pos = 0;
    let pendingPax: Record<string, string> = {};
    let pendingLongLink: string | null = null;

    try {
      while (pos + 512 <= st.size) {
        const n = fs.readSync(fd, header, 0, 512, pos);
        if (n < 512) throw new Error('更新包格式損毀（標頭不足 512 位元組）');
        if (isZeroBlock(header)) {
          pos += 512;
          continue;
        }
        if (!verifyHeaderChecksum(header)) {
          throw new Error(`更新包格式損毀（位移 ${pos} 處標頭校驗碼不符）`);
        }

        const rawName = readCString(header, 0, 100);
        const prefix = readCString(header, 345, 155);
        const mode = parseOctalOrBase256(header, 100, 8);
        let size = parseOctalOrBase256(header, 124, 12);
        const typeflagChar = header[156] === 0 ? '0' : String.fromCharCode(header[156]);
        const dataOffset = pos + 512;

        if (pendingPax.size !== undefined) {
          size = Number(pendingPax.size);
        }
        if (!Number.isFinite(size) || size < 0 || dataOffset + size > st.size) {
          throw new Error(`更新包格式損毀（檔案長度超出封包大小：${rawName}）`);
        }

        if (typeflagChar === 'x' || typeflagChar === 'g') {
          const paxBuf = Buffer.allocUnsafe(size);
          if (size > 0) fs.readSync(fd, paxBuf, 0, size, dataOffset);
          const parsed = parsePaxRecords(paxBuf);
          if (typeflagChar === 'x') pendingPax = { ...pendingPax, ...parsed };
          pos = dataOffset + align512(size);
          continue;
        }

        if (typeflagChar === 'L') {
          const nameBuf = Buffer.allocUnsafe(size);
          if (size > 0) fs.readSync(fd, nameBuf, 0, size, dataOffset);
          pendingLongLink = nameBuf.toString('utf8').replace(/\0+$/, '');
          pos = dataOffset + align512(size);
          continue;
        }

        let entryPath =
          pendingPax.path ??
          pendingLongLink ??
          (prefix ? `${prefix}/${rawName}` : rawName);
        pendingPax = {};
        pendingLongLink = null;
        entryPath = entryPath.replace(/^\.\/+/, '').replace(/^\/+/, '');

        if ((typeflagChar === '0' || typeflagChar === '\0') && entryPath && !entryPath.endsWith('/')) {
          list.push({ path: entryPath, size, dataOffset, mode });
        }

        pos = dataOffset + align512(size);
      }
    } finally {
      fs.closeSync(fd);
    }

    return new TarIndex(tarPath, st.size, list);
  }

  list(): TarEntryMeta[] {
    return [...this.entries.values()];
  }

  get(entryPath: string): TarEntryMeta | undefined {
    return this.entries.get(entryPath.replace(/^\.\/+/, '').replace(/^\/+/, ''));
  }

  has(entryPath: string): boolean {
    return this.get(entryPath) !== undefined;
  }

  readBuffer(entryPath: string, maxBytes = 128 * 1024 * 1024): Buffer {
    const meta = this.get(entryPath);
    if (!meta) throw new Error(`更新包缺少必要檔案：${entryPath}`);
    if (meta.size > maxBytes) {
      throw new Error(`檔案 ${entryPath} 超過記憶體讀取上限`);
    }
    const out = Buffer.allocUnsafe(meta.size);
    if (meta.size === 0) return out;
    const fd = fs.openSync(this.tarPath, 'r');
    try {
      const n = fs.readSync(fd, out, 0, meta.size, meta.dataOffset);
      if (n !== meta.size) throw new Error(`更新包檔案讀取不完整：${entryPath}`);
    } finally {
      fs.closeSync(fd);
    }
    return out;
  }

  readText(entryPath: string): string {
    return this.readBuffer(entryPath).toString('utf8');
  }

  computeSha256(entryPath: string): string {
    const meta = this.get(entryPath);
    if (!meta) throw new Error(`更新包缺少檔案：${entryPath}`);
    const hash = crypto.createHash('sha256');
    if (meta.size === 0) return hash.digest('hex');

    const fd = fs.openSync(this.tarPath, 'r');
    const chunk = Buffer.allocUnsafe(1024 * 1024);
    let remaining = meta.size;
    let offset = meta.dataOffset;
    try {
      while (remaining > 0) {
        const toRead = Math.min(chunk.length, remaining);
        const n = fs.readSync(fd, chunk, 0, toRead, offset);
        if (n <= 0) throw new Error(`更新包檔案提前結束：${entryPath}`);
        hash.update(chunk.subarray(0, n));
        remaining -= n;
        offset += n;
      }
    } finally {
      fs.closeSync(fd);
    }
    return hash.digest('hex');
  }

  extractFileTo(entryPath: string, destinationPath: string): void {
    const meta = this.get(entryPath);
    if (!meta) throw new Error(`更新包缺少檔案：${entryPath}`);
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    const inFd = fs.openSync(this.tarPath, 'r');
    const outFd = fs.openSync(destinationPath, 'w', meta.mode || 0o644);
    const chunk = Buffer.allocUnsafe(1024 * 1024);
    let remaining = meta.size;
    let offset = meta.dataOffset;
    try {
      while (remaining > 0) {
        const toRead = Math.min(chunk.length, remaining);
        const n = fs.readSync(inFd, chunk, 0, toRead, offset);
        if (n <= 0) throw new Error(`更新包檔案提前結束：${entryPath}`);
        fs.writeSync(outFd, chunk, 0, n);
        remaining -= n;
        offset += n;
      }
    } finally {
      fs.closeSync(outFd);
      fs.closeSync(inFd);
    }
  }
}
