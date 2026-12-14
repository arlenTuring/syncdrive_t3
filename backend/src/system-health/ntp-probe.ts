import { createSocket } from 'node:dgram';
import { lookup } from 'node:dns/promises';

/**
 * 向校時伺服器量一次時間偏移（SNTP，RFC 4330）。只量、不改主機時鐘——主機校時由作業系統負責，
 * 這裡讓系統基礎設定能顯示「實際量到的偏移」，不再是儲存時寫入的固定值（BUG-008）。
 */
export type NtpProbeResult = { offsetMs: number; roundTripMs: number };

const NTP_EPOCH_OFFSET_SECONDS = 2_208_988_800;

function readTimestamp(buffer: Buffer, at: number): number {
  const seconds = buffer.readUInt32BE(at);
  const fraction = buffer.readUInt32BE(at + 4);
  return (seconds - NTP_EPOCH_OFFSET_SECONDS) * 1000 + (fraction / 2 ** 32) * 1000;
}

/** 由四個時間點算偏移：((T2 − T1) + (T3 − T4)) / 2 */
export function ntpOffset(t1: number, t2: number, t3: number, t4: number): NtpProbeResult {
  return { offsetMs: ((t2 - t1) + (t3 - t4)) / 2, roundTripMs: (t4 - t1) - (t3 - t2) };
}

/**
 * 先查好位址再量（查名稱的時間不算進來回），連量 3 次取來回最短的一次——來回越短，
 * 去回不對稱造成的誤差越小。
 */
export async function probeNtp(host: string, timeoutMs = 3000): Promise<NtpProbeResult> {
  const { address } = await lookup(host, { family: 4 });
  let best: NtpProbeResult | null = null;
  let lastError: unknown = null;
  for (let i = 0; i < 3; i += 1) {
    try {
      const sample = await probeOnce(address, timeoutMs);
      if (!best || sample.roundTripMs < best.roundTripMs) best = sample;
    } catch (error) {
      lastError = error;
    }
  }
  if (!best) throw lastError instanceof Error ? lastError : new Error('校時伺服器沒有回應');
  return best;
}

function probeOnce(host: string, timeoutMs: number, now: () => number = Date.now): Promise<NtpProbeResult> {
  return new Promise((resolve, reject) => {
    const socket = createSocket('udp4');
    const request = Buffer.alloc(48);
    request[0] = 0x1b; // LI=0, VN=3, Mode=3（client）
    let t1 = 0;
    const finish = (fn: () => void) => {
      clearTimeout(timer);
      socket.close();
      fn();
    };
    const timer = setTimeout(() => finish(() => reject(new Error('校時伺服器沒有回應'))), timeoutMs);
    socket.once('error', (error) => finish(() => reject(error)));
    socket.once('message', (message) => {
      const t4 = now();
      if (message.length < 48) return finish(() => reject(new Error('校時伺服器回應格式不對')));
      const stratum = message[1];
      if (stratum === 0) return finish(() => reject(new Error('校時伺服器拒絕服務')));
      const t2 = readTimestamp(message, 32);
      const t3 = readTimestamp(message, 40);
      finish(() => resolve(ntpOffset(t1, t2, t3, t4)));
    });
    t1 = now();
    socket.send(request, 123, host, (error) => {
      if (error) finish(() => reject(error));
    });
  });
}
