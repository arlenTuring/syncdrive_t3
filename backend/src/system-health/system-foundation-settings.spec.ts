import {
  createDefaultSystemFoundationSettings,
  foundationSettingsErrors,
  normalizeSystemFoundationSettings,
} from './system-foundation-settings';

describe('系統基礎設定檢查（BUG-036）', () => {
  it('預設值與正常修改都通過', () => {
    expect(foundationSettingsErrors(createDefaultSystemFoundationSettings())).toEqual([]);
    const ok = createDefaultSystemFoundationSettings();
    ok.locale.timeZone = 'UTC';
    ok.mqtt.brokerHost = '192.168.1.20';
    ok.globalParams.tripMajorDelaySeconds = 300;
    expect(foundationSettingsErrors(ok)).toEqual([]);
  });

  it('F35-S02 的錯誤值全部擋下並逐欄說明', () => {
    const bad = createDefaultSystemFoundationSettings() as unknown as Record<string, Record<string, unknown>>;
    bad.locale.timeZone = 'Mars/Base';
    bad.mqtt.brokerPort = 99999;
    bad.mqtt.keepaliveSeconds = -1;
    bad.ntp.maxDriftMs = -500;
    bad.globalParams.defaultVehicleSpeedLimitKmh = -10;
    bad.globalParams.tripMajorDelaySeconds = 10;
    const errors = foundationSettingsErrors(bad);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Mars/Base'),
        expect.stringContaining('MQTT 埠'),
        expect.stringContaining('MQTT 心跳間隔'),
        expect.stringContaining('NTP 最大允許時差'),
        expect.stringContaining('解除後恢復車速上限'),
        expect.stringContaining('要比一般延誤判定（60 秒）長'),
      ]),
    );
    expect(errors).toHaveLength(6);
  });

  it('數字欄位送文字、小數、列舉外的值都擋', () => {
    const errors = foundationSettingsErrors({
      mqtt: { brokerPort: 'abc', qos: 3, brokerHost: 'bad host!' },
      ntp: { maxDriftMs: 1.5, syncInterval: '2m' },
    });
    expect(errors).toHaveLength(5);
  });

  it('車輛最高設計車速：預設 40，恢復車速不能超過它（BUG-036）', () => {
    expect(normalizeSystemFoundationSettings({}).globalParams.vehicleMaxSpeedKmh).toBe(40);
    expect(foundationSettingsErrors({ globalParams: { vehicleMaxSpeedKmh: 60, defaultVehicleSpeedLimitKmh: 50 } })).toEqual([]);
    expect(foundationSettingsErrors({ globalParams: { vehicleMaxSpeedKmh: 30, defaultVehicleSpeedLimitKmh: 40 } }))
      .toEqual(['解除後恢復車速上限（40 km/h）不能超過車輛最高設計車速（30 km/h）']);
    expect(foundationSettingsErrors({ globalParams: { vehicleMaxSpeedKmh: 0 } })).toHaveLength(1);
  });

  it('讀出時遇到不存在的時區退回預設，不讓清單 500', () => {
    expect(normalizeSystemFoundationSettings({ locale: { timeZone: 'Mars/Base' } }).locale.timeZone).toBe('Asia/Taipei');
  });
});
