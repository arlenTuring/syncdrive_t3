import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import type { UpdaterLogger } from './logger';
import { installMqttCertRenewTimer, MQTT_CERT_UNITS } from './updater';

const logger = { info() {} } as unknown as UpdaterLogger;
const repoUnits = path.resolve(__dirname, '../../deploy/systemd');

test('MQTT 憑證續簽排程：照 deploy/systemd 寫入，路徑換成實際安裝位置', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mqtt-timer-'));
  const installRoot = path.join(tmp, 'srv', 'syncdrive');
  const unitDir = path.join(tmp, 'units');
  fs.mkdirSync(unitDir);
  assert.equal(installMqttCertRenewTimer(installRoot, logger, unitDir), false, '沒有單元檔時略過');

  fs.mkdirSync(path.join(installRoot, 'deploy'), { recursive: true });
  fs.cpSync(repoUnits, path.join(installRoot, 'deploy', 'systemd'), { recursive: true });
  assert.equal(installMqttCertRenewTimer(installRoot, logger, unitDir), true);
  const service = fs.readFileSync(path.join(unitDir, 'mqtt-certs.service'), 'utf8');
  assert.match(service, new RegExp(`ExecStart=${installRoot}/deploy/mqtt-certs-renew.sh`));
  assert.doesNotMatch(service, /\/opt\/syncdrive_t3/);
  for (const u of MQTT_CERT_UNITS) assert.ok(fs.existsSync(path.join(unitDir, u)), u);
  fs.rmSync(tmp, { recursive: true, force: true });
});
