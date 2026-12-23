import { Worker } from 'node:worker_threads';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  IntermediateCaSigner,
  positiveSerialNumber,
  type IssuedClientCertificate,
} from '@syncdrive/telemetry-eta-core';

export { positiveSerialNumber, type IssuedClientCertificate };

type WorkerReply = { issued: IssuedClientCertificate[] } | { status?: number; message: string };

const WORKER_SCRIPT = `
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const { IntermediateCaSigner } = require(workerData.corePath);
const signer = new IntermediateCaSigner(
  () => workerData.certDir,
  undefined,
  (filePath, error) => console.error('讀不到 ' + filePath + '：' + error.message),
);
try {
  parentPort.postMessage({ issued: workerData.codes.map((code) => signer.issue(code, workerData.expiresAt)) });
} catch (error) {
  parentPort.postMessage({ status: error.getStatus?.(), message: error.message });
}
`;

@Injectable()
export class VehicleCertificateIssuer {
  private readonly logger = new Logger(VehicleCertificateIssuer.name);
  private readonly signer: IntermediateCaSigner;

  constructor(private readonly config: ConfigService) {
    this.signer = new IntermediateCaSigner(
      () => this.certDir(),
      undefined,
      (filePath, error) => this.logger.error(`讀不到 ${filePath}：${error.message}`),
    );
  }

  rootCertificate(): string | null {
    return this.signer.rootCertificate();
  }

  intermediateCertificate(): string | null {
    return this.signer.intermediateCertificate();
  }

  /** 在背景執行緒簽：每張約 0.4 秒，11 張在主執行緒連著簽會讓後端停約 4 秒（2026-12-21、22 換金鑰時） */
  issueAll(codes: string[], expiresAt: number): Promise<IssuedClientCertificate[]> {
    return new Promise((resolve, reject) => {
      const worker = new Worker(WORKER_SCRIPT, {
        eval: true,
        workerData: {
          corePath: require.resolve('@syncdrive/telemetry-eta-core'), certDir: this.certDir(), codes, expiresAt,
        },
      });
      worker.once('message', (reply: WorkerReply) => {
        if ('issued' in reply) resolve(reply.issued);
        // 錯誤過執行緒會失去類別，503（中介 CA 沒掛載）要還原，其他照舊當內部錯誤
        else reject(reply.status === 503 ? new ServiceUnavailableException(reply.message) : new Error(reply.message));
      });
      worker.once('error', reject);
      // 已經收到結果時 reject 不會有作用
      worker.once('exit', (code) => reject(new Error(`簽發憑證背景執行緒沒有回傳結果就結束（exit ${code}）`)));
    });
  }

  private certDir(): string {
    return this.config.get<string>('MQTT_CERT_DIR', '/mqtt-certs');
  }
}
