import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';
import {
  positiveSerialNumber,
  VehicleCertificateIssuer,
} from './vehicle-certificate.issuer';

describe('VehicleCertificateIssuer', () => {
  it('encodes positive serial numbers without redundant DER padding', () => {
    expect(positiveSerialNumber(Buffer.from('01'.repeat(16), 'hex'))).toBe('01'.repeat(16));
    expect(positiveSerialNumber(Buffer.from('ff'.repeat(16), 'hex'))).toBe(`7f${'ff'.repeat(15)}`);
    expect(positiveSerialNumber(Buffer.alloc(16))).toBe(`01${'00'.repeat(15)}`);
  });

  it('issues a certificate accepted by OpenSSL', async () => {
    const config = new ConfigService({ MQTT_CERT_DIR: '../mosquitto/certs' });
    const issuer = new VehicleCertificateIssuer(config);
    const [issued] = await issuer.issueAll(['PMS99'], Date.now() + 60_000);

    const cert = new crypto.X509Certificate(issued.certificate);
    expect(cert.subject).toContain('CN=PMS99');
    expect(Number.parseInt(cert.serialNumber.slice(0, 2), 16)).toBeLessThan(0x80);
    expect(cert.serialNumber).not.toMatch(/^00/);
  });

  it('一次簽 11 張時主執行緒照常運作，憑證都由中介 CA 簽發、私鑰相符', async () => {
    const issuer = new VehicleCertificateIssuer(new ConfigService({ MQTT_CERT_DIR: '../mosquitto/certs' }));
    const codes = Array.from({ length: 11 }, (_, i) => `PMS${String(i + 1).padStart(2, '0')}`);
    let last = Date.now();
    let longest = 0;
    const timer = setInterval(() => { longest = Math.max(longest, Date.now() - last); last = Date.now(); }, 10);
    const issued = await issuer.issueAll(codes, Date.now() + 60_000);
    clearInterval(timer);

    expect(issued.map((item) => item.vehicle_code)).toEqual(codes);
    const ca = new crypto.X509Certificate(issuer.intermediateCertificate() ?? '');
    for (const item of issued) {
      const cert = new crypto.X509Certificate(item.certificate);
      expect(cert.verify(ca.publicKey)).toBe(true);
      expect(cert.checkPrivateKey(crypto.createPrivateKey(item.private_key))).toBe(true);
    }
    // 系統記「主執行緒卡住」的門檻是 1.5 秒
    expect(longest).toBeLessThan(1_000);
  });

  it('簽發用金鑰沒掛載：照舊回 503，不是內部錯誤', async () => {
    const issuer = new VehicleCertificateIssuer(new ConfigService({ MQTT_CERT_DIR: '/nonexistent' }));
    await expect(issuer.issueAll(['PMS01'], Date.now() + 60_000)).rejects.toMatchObject({ status: 503 });
  });
});
