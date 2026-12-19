import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  IntermediateCaSigner,
  positiveSerialNumber,
  type IssuedClientCertificate,
} from '@syncdrive/telemetry-eta-core';

export { positiveSerialNumber, type IssuedClientCertificate };

@Injectable()
export class VehicleCertificateIssuer {
  private readonly logger = new Logger(VehicleCertificateIssuer.name);
  private readonly signer: IntermediateCaSigner;

  constructor(private readonly config: ConfigService) {
    this.signer = new IntermediateCaSigner(
      () => this.config.get<string>('MQTT_CERT_DIR', '/mqtt-certs'),
      () => this.logger.log('中介 CA 已更換，重新載入簽發用金鑰'),
      (filePath, error) => this.logger.error(`讀不到 ${filePath}：${error.message}`),
    );
  }

  rootCertificate(): string | null {
    return this.signer.rootCertificate();
  }

  intermediateCertificate(): string | null {
    return this.signer.intermediateCertificate();
  }

  issue(vehicleCode: string, expiresAt: number): IssuedClientCertificate {
    return this.signer.issue(vehicleCode, expiresAt);
  }
}
