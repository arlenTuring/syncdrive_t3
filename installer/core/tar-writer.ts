import * as fs from 'node:fs';

function writeOctal(buf: Buffer, offset: number, length: number, value: number): void {
  const str = Math.max(0, Math.floor(value)).toString(8).padStart(length - 1, '0');
  buf.write(str.slice(-(length - 1)), offset, length - 1, 'ascii');
  buf[offset + length - 1] = 0;
}

function finalizeChecksum(header: Buffer): void {
  header.fill(0x20, 148, 156);
  let sum = 0;
  for (let i = 0; i < 512; i += 1) sum += header[i];
  const oct = sum.toString(8).padStart(6, '0');
  header.write(oct, 148, 6, 'ascii');
  header[154] = 0;
  header[155] = 0x20;
}

function formatPaxRecord(key: string, value: string): Buffer {
  const body = ` ${key}=${value}\n`;
  const bodyBytes = Buffer.byteLength(body, 'utf8');
  let digits = String(bodyBytes + 1).length;
  let total = digits + bodyBytes;
  if (String(total).length !== digits) {
    digits = String(total).length;
    total = digits + bodyBytes;
  }
  return Buffer.from(`${total}${body}`, 'utf8');
}

function buildUstarHeader(args: {
  name: string;
  size: number;
  mode: number;
  mtimeSec: number;
  typeflag: string;
}): Buffer {
  const h = Buffer.alloc(512, 0);
  h.write(args.name.slice(0, 100), 0, 'utf8');
  writeOctal(h, 100, 8, args.mode & 0o7777);
  writeOctal(h, 108, 8, 0);
  writeOctal(h, 116, 8, 0);
  writeOctal(h, 124, 12, args.size >= 0o77777777777 ? 0 : args.size);
  writeOctal(h, 136, 12, args.mtimeSec);
  h.write(args.typeflag, 156, 1, 'ascii');
  h.write('ustar\0', 257, 6, 'ascii');
  h.write('00', 263, 2, 'ascii');
  h.write('root', 265, 4, 'ascii');
  h.write('root', 297, 4, 'ascii');
  finalizeChecksum(h);
  return h;
}

function padTo512(size: number): number {
  const rem = size % 512;
  return rem === 0 ? 0 : 512 - rem;
}

export class TarWriter {
  private readonly fd: number;

  constructor(outputPath: string) {
    this.fd = fs.openSync(outputPath, 'w', 0o644);
  }

  private writeHeaderWithPax(archivePath: string, size: number, mode: number, mtimeSec: number): void {
    const normalized = archivePath.replace(/^\/+/, '');
    const needsPaxPath = Buffer.byteLength(normalized, 'utf8') > 99 || /[^\x20-\x7e]/.test(normalized);
    const needsPaxSize = size >= 0o77777777777;

    if (needsPaxPath || needsPaxSize) {
      const records: Buffer[] = [];
      if (needsPaxPath) records.push(formatPaxRecord('path', normalized));
      if (needsPaxSize) records.push(formatPaxRecord('size', String(size)));
      const paxPayload = Buffer.concat(records);
      const paxHeader = buildUstarHeader({
        name: 'PaxHeaders.0/entry',
        size: paxPayload.length,
        mode: 0o644,
        mtimeSec,
        typeflag: 'x',
      });
      fs.writeSync(this.fd, paxHeader);
      fs.writeSync(this.fd, paxPayload);
      const pad = padTo512(paxPayload.length);
      if (pad > 0) fs.writeSync(this.fd, Buffer.alloc(pad, 0));
    }

    const asciiFallback = normalized.replace(/[^\x20-\x7e]/g, '_').slice(-99);
    const header = buildUstarHeader({
      name: needsPaxPath ? asciiFallback : normalized,
      size,
      mode,
      mtimeSec,
      typeflag: '0',
    });
    fs.writeSync(this.fd, header);
  }

  addBuffer(archivePath: string, content: Buffer, opts?: { mode?: number; mtimeSec?: number }): void {
    const mode = opts?.mode ?? 0o644;
    const mtimeSec = opts?.mtimeSec ?? Math.floor(Date.now() / 1000);
    this.writeHeaderWithPax(archivePath, content.length, mode, mtimeSec);
    if (content.length > 0) {
      fs.writeSync(this.fd, content);
      const pad = padTo512(content.length);
      if (pad > 0) fs.writeSync(this.fd, Buffer.alloc(pad, 0));
    }
  }

  addFile(archivePath: string, sourceFilePath: string, opts?: { mode?: number; mtimeSec?: number }): void {
    const st = fs.statSync(sourceFilePath);
    const mode = opts?.mode ?? (st.mode & 0o777);
    const mtimeSec = opts?.mtimeSec ?? Math.floor(st.mtimeMs / 1000);
    this.writeHeaderWithPax(archivePath, st.size, mode, mtimeSec);

    if (st.size > 0) {
      const inFd = fs.openSync(sourceFilePath, 'r');
      const chunk = Buffer.allocUnsafe(1024 * 1024);
      let remaining = st.size;
      let readPos = 0;
      try {
        while (remaining > 0) {
          const toRead = Math.min(chunk.length, remaining);
          const n = fs.readSync(inFd, chunk, 0, toRead, readPos);
          if (n <= 0) throw new Error(`讀取檔案提前結束：${sourceFilePath}`);
          fs.writeSync(this.fd, chunk, 0, n);
          remaining -= n;
          readPos += n;
        }
      } finally {
        fs.closeSync(inFd);
      }
      const pad = padTo512(st.size);
      if (pad > 0) fs.writeSync(this.fd, Buffer.alloc(pad, 0));
    }
  }

  close(): void {
    fs.writeSync(this.fd, Buffer.alloc(1024, 0));
    fs.closeSync(this.fd);
  }
}
