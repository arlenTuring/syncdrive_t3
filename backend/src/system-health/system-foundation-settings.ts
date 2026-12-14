export const SYSTEM_FOUNDATION_SETTINGS_KEY = 'system.foundation.settings';

export type LocaleSettings = {
  uiLocale: 'zh-TW' | 'en-US';
  timeZone: string;
};

export type NtpSettings = {
  primaryServer: string;
  backupServer: string;
  syncInterval: '15m' | '1h' | '6h' | '12h' | '24h';
  maxDriftMs: number;
  /** 上次成功同步時間（ISO）；僅後端寫入 */
  lastSyncAt: string | null;
  /** 當前時間偏移 ms；僅後端寫入 */
  currentOffsetMs: number | null;
};

export type SslSettings = {
  /** TLS 1.1 一律停用；保留欄位僅相容舊資料 */
  allowTls11: boolean;
  allowTls12: boolean;
  allowTls13: boolean;
  cipherSuite: 'high' | 'compatible' | 'legacy';
};

export type SecurityTimeoutAction = 'auto_reject' | 'auto_approve' | 'escalate';

export type SecuritySettings = {
  dualConfirmEnabled: boolean;
  auditorRoleIds: string[];
  approvalValidityMinutes: 5 | 15 | 30 | 60 | 120;
  timeoutAction: SecurityTimeoutAction;
};

export type MqttAuthMode = 'mtls' | 'tls_userpass' | 'plain';

export type MqttQos = 0 | 1 | 2;

export type MqttSettings = {
  brokerHost: string;
  brokerPort: number;
  authMode: MqttAuthMode;
  qos: MqttQos;
  clientIdPrefix: string;
  keepaliveSeconds: number;
  username: string;
  /** 密碼僅存於系統設定；前端以遮罩顯示 */
  password: string;
};

export type GlobalParamSettings = {
  /**
   * 車輛最高設計車速（km/h）：系統上線的設計值。降級限速、虛擬圍籬速限、解除後恢復車速
   * 都不能超過它（BUG-036：原本 40 km/h 分散寫死在各處）。
   */
  vehicleMaxSpeedKmh: number;
  defaultVehicleSpeedLimitKmh: number;
  /** 超過計畫結束幾秒算班車延誤（規則見 order/trip-delay.ts） */
  tripDelayToleranceSeconds: number;
  /** 超過計畫幾秒算嚴重延誤（ETA 的 MAJOR_DELAY 與之後的延誤分級共用） */
  tripMajorDelaySeconds: number;
};

export type SystemFoundationSettings = {
  locale: LocaleSettings;
  ntp: NtpSettings;
  ssl: SslSettings;
  security: SecuritySettings;
  mqtt: MqttSettings;
  globalParams: GlobalParamSettings;
};

export type FoundationSectionId =
  | 'locale'
  | 'ntp'
  | 'ssl'
  | 'security'
  | 'mqtt'
  | 'globalParams';

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

export function createDefaultSystemFoundationSettings(): SystemFoundationSettings {
  return {
    locale: {
      uiLocale: 'zh-TW',
      timeZone: 'Asia/Taipei',
    },
    ntp: {
      primaryServer: 'time.stdtime.gov.tw',
      backupServer: 'pool.ntp.org',
      syncInterval: '1h',
      maxDriftMs: 500,
      lastSyncAt: null,
      currentOffsetMs: null,
    },
    ssl: {
      allowTls11: false,
      allowTls12: true,
      allowTls13: true,
      cipherSuite: 'high',
    },
    security: {
      dualConfirmEnabled: true,
      auditorRoleIds: ['admin'],
      approvalValidityMinutes: 15,
      timeoutAction: 'auto_reject',
    },
    mqtt: {
      brokerHost: 'mqtt.avms-fleet.internal',
      brokerPort: 8883,
      authMode: 'mtls',
      qos: 1,
      clientIdPrefix: 'AVMS_EDGE_HUB_',
      keepaliveSeconds: 60,
      username: 'avms_fleet_service',
      password: '',
    },
    globalParams: {
      vehicleMaxSpeedKmh: 40,
      defaultVehicleSpeedLimitKmh: 40,
      tripDelayToleranceSeconds: 60,
      tripMajorDelaySeconds: 180,
    },
  };
}

function pickString(v: unknown, fallback: string): string {
  return typeof v === 'string' ? v : fallback;
}

function pickNumber(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function pickBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

export function normalizeSystemFoundationSettings(
  raw: unknown,
): SystemFoundationSettings {
  const d = createDefaultSystemFoundationSettings();
  if (!isRecord(raw)) return d;

  const locale = isRecord(raw.locale) ? raw.locale : {};
  const ntp = isRecord(raw.ntp) ? raw.ntp : {};
  const ssl = isRecord(raw.ssl) ? raw.ssl : {};
  const security = isRecord(raw.security) ? raw.security : {};
  const mqtt = isRecord(raw.mqtt) ? raw.mqtt : {};
  const globalParams = isRecord(raw.globalParams) ? raw.globalParams : {};

  const uiLocaleRaw = pickString(locale.uiLocale, d.locale.uiLocale);
  const uiLocale =
    uiLocaleRaw === 'en-US' || uiLocaleRaw === 'zh-TW'
      ? uiLocaleRaw
      : d.locale.uiLocale;

  const syncIntervalRaw = pickString(ntp.syncInterval, d.ntp.syncInterval);
  const syncInterval = (
    ['15m', '1h', '6h', '12h', '24h'] as const
  ).includes(syncIntervalRaw as NtpSettings['syncInterval'])
    ? (syncIntervalRaw as NtpSettings['syncInterval'])
    : d.ntp.syncInterval;


  // 存進去的時區若不存在（舊資料或手改資料庫），讀出時退回預設，避免依時區格式化的清單全部 500（BUG-036）
  const timeZoneRaw = pickString(locale.timeZone, d.locale.timeZone);

  return {
    locale: {
      uiLocale,
      timeZone: isValidTimeZone(timeZoneRaw) ? timeZoneRaw : d.locale.timeZone,
    },
    ntp: {
      primaryServer: pickString(ntp.primaryServer, d.ntp.primaryServer),
      backupServer: pickString(ntp.backupServer, d.ntp.backupServer),
      syncInterval,
      maxDriftMs: pickNumber(ntp.maxDriftMs, d.ntp.maxDriftMs),
      lastSyncAt:
        typeof ntp.lastSyncAt === 'string' || ntp.lastSyncAt === null
          ? (ntp.lastSyncAt as string | null)
          : d.ntp.lastSyncAt,
      currentOffsetMs:
        ntp.currentOffsetMs === null
          ? null
          : pickNumber(ntp.currentOffsetMs, d.ntp.currentOffsetMs ?? 0),
    },
    ssl: {
      allowTls11: false,
      allowTls12: pickBool(ssl.allowTls12, d.ssl.allowTls12),
      allowTls13: pickBool(ssl.allowTls13, d.ssl.allowTls13),
      cipherSuite: (['high', 'compatible', 'legacy'] as const).includes(
        ssl.cipherSuite as SslSettings['cipherSuite'],
      )
        ? (ssl.cipherSuite as SslSettings['cipherSuite'])
        : d.ssl.cipherSuite,
    },
    security: {
      dualConfirmEnabled: pickBool(
        security.dualConfirmEnabled ??
          security.requireDualConfirmForCritical,
        d.security.dualConfirmEnabled,
      ),
      auditorRoleIds: Array.isArray(security.auditorRoleIds)
        ? security.auditorRoleIds.filter(
            (id): id is string => typeof id === 'string',
          )
        : d.security.auditorRoleIds,
      approvalValidityMinutes: (
        [5, 15, 30, 60, 120] as const
      ).includes(
        Number(security.approvalValidityMinutes) as SecuritySettings['approvalValidityMinutes'],
      )
        ? (Number(
            security.approvalValidityMinutes,
          ) as SecuritySettings['approvalValidityMinutes'])
        : d.security.approvalValidityMinutes,
      timeoutAction: (
        ['auto_reject', 'auto_approve', 'escalate'] as const
      ).includes(security.timeoutAction as SecurityTimeoutAction)
        ? (security.timeoutAction as SecurityTimeoutAction)
        : d.security.timeoutAction,
    },
    mqtt: {
      brokerHost: pickString(mqtt.brokerHost, d.mqtt.brokerHost),
      brokerPort: pickNumber(mqtt.brokerPort, d.mqtt.brokerPort),
      authMode: (['mtls', 'tls_userpass', 'plain'] as const).includes(
        mqtt.authMode as MqttAuthMode,
      )
        ? (mqtt.authMode as MqttAuthMode)
        : mqtt.useTls
          ? 'tls_userpass'
          : d.mqtt.authMode,
      qos: ([0, 1, 2] as const).includes(Number(mqtt.qos) as MqttQos)
        ? (Number(mqtt.qos) as MqttQos)
        : d.mqtt.qos,
      clientIdPrefix: pickString(mqtt.clientIdPrefix, d.mqtt.clientIdPrefix),
      keepaliveSeconds: pickNumber(
        mqtt.keepaliveSeconds,
        d.mqtt.keepaliveSeconds,
      ),
      username: pickString(mqtt.username, d.mqtt.username),
      password: pickString(mqtt.password, d.mqtt.password),
    },
    globalParams: {
      vehicleMaxSpeedKmh: pickNumber(
        globalParams.vehicleMaxSpeedKmh,
        d.globalParams.vehicleMaxSpeedKmh,
      ),
      defaultVehicleSpeedLimitKmh: pickNumber(
        globalParams.defaultVehicleSpeedLimitKmh,
        d.globalParams.defaultVehicleSpeedLimitKmh,
      ),
      tripDelayToleranceSeconds: Math.max(0, pickNumber(
        globalParams.tripDelayToleranceSeconds,
        d.globalParams.tripDelayToleranceSeconds,
      )),
      tripMajorDelaySeconds: Math.max(0, pickNumber(
        globalParams.tripMajorDelaySeconds,
        d.globalParams.tripMajorDelaySeconds,
      )),
    },
  };
}

/** IANA 時區是否存在（Asia/Taipei、UTC…）；Mars/Base 這類不存在的值會讓 Intl 拋錯 */
export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** 欄位值域。前端表單的上下限跟這裡一致（SystemFoundationSettingsPanel） */
export const FOUNDATION_LIMITS = {
  ntpMaxDriftMs: [1, 60_000],
  mqttBrokerPort: [1, 65_535],
  mqttKeepaliveSeconds: [10, 600],
  tripDelayToleranceSeconds: [0, 3_600],
  tripMajorDelaySeconds: [0, 3_600],
  vehicleMaxSpeedKmh: [1, 200],
  defaultVehicleSpeedLimitKmh: [1, 200],
} as const;

const HOST_PATTERN = /^(?=.{1,253}$)[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;

/**
 * 儲存前檢查（BUG-036）。normalize 只整理格式、把看不懂的值換成預設，不能拿來擋錯誤輸入：
 * 這裡看使用者送來的原始值，有送的欄位不合理就列出中文原因，整份不存。
 */
export function foundationSettingsErrors(raw: unknown): string[] {
  if (!isRecord(raw)) return ['設定內容格式不正確'];
  const errors: string[] = [];
  const section = (key: string) => (isRecord(raw[key]) ? (raw[key] as Record<string, unknown>) : null);
  const has = (obj: Record<string, unknown> | null, key: string) => obj != null && obj[key] !== undefined;

  const number = (
    obj: Record<string, unknown> | null,
    key: string,
    label: string,
    [min, max]: readonly [number, number],
    unit = '',
  ) => {
    if (!has(obj, key)) return;
    const value = obj![key];
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
      errors.push(`${label}要是 ${min}～${max}${unit}之間的整數`);
    }
  };
  const oneOf = (obj: Record<string, unknown> | null, key: string, label: string, allowed: readonly unknown[]) => {
    if (!has(obj, key)) return;
    const value = obj![key];
    if (!allowed.some((option) => option === value || (typeof option === 'number' && Number(value) === option))) {
      errors.push(`${label}只能是 ${allowed.join('、')}`);
    }
  };
  const host = (obj: Record<string, unknown> | null, key: string, label: string) => {
    if (!has(obj, key)) return;
    const value = obj![key];
    if (typeof value !== 'string' || !HOST_PATTERN.test(value.trim())) errors.push(`${label}要是主機名稱或 IP`);
  };
  const text = (obj: Record<string, unknown> | null, key: string, label: string, max: number, required = false) => {
    if (!has(obj, key)) return;
    const value = obj![key];
    if (typeof value !== 'string') errors.push(`${label}要是文字`);
    else if (required && !value.trim()) errors.push(`${label}不可空白`);
    else if (value.length > max) errors.push(`${label}最多 ${max} 個字`);
  };

  const locale = section('locale');
  if (has(locale, 'timeZone') && !isValidTimeZone(locale!.timeZone)) {
    errors.push(`時區「${String(locale!.timeZone)}」不存在，請用 IANA 時區名稱（例如 Asia/Taipei）`);
  }
  oneOf(locale, 'uiLocale', '介面語系', ['zh-TW', 'en-US']);

  const ntp = section('ntp');
  host(ntp, 'primaryServer', '主要 NTP 伺服器');
  if (has(ntp, 'backupServer') && String(ntp!.backupServer ?? '').trim() !== '') host(ntp, 'backupServer', '備用 NTP 伺服器');
  oneOf(ntp, 'syncInterval', 'NTP 同步間隔', ['15m', '1h', '6h', '12h', '24h']);
  number(ntp, 'maxDriftMs', 'NTP 最大允許時差', FOUNDATION_LIMITS.ntpMaxDriftMs, ' 毫秒');

  const ssl = section('ssl');
  oneOf(ssl, 'cipherSuite', '加密套件', ['high', 'compatible', 'legacy']);
  if (ssl && ssl.allowTls12 === false && ssl.allowTls13 === false) errors.push('TLS 1.2 與 1.3 至少要開一個');

  const security = section('security');
  oneOf(security, 'approvalValidityMinutes', '核准有效時間', [5, 15, 30, 60, 120]);
  oneOf(security, 'timeoutAction', '逾時處理方式', ['auto_reject', 'auto_approve', 'escalate']);

  const mqtt = section('mqtt');
  host(mqtt, 'brokerHost', 'MQTT 主機');
  number(mqtt, 'brokerPort', 'MQTT 埠', FOUNDATION_LIMITS.mqttBrokerPort);
  oneOf(mqtt, 'authMode', 'MQTT 認證方式', ['mtls', 'tls_userpass', 'plain']);
  oneOf(mqtt, 'qos', 'MQTT QoS', [0, 1, 2]);
  number(mqtt, 'keepaliveSeconds', 'MQTT 心跳間隔', FOUNDATION_LIMITS.mqttKeepaliveSeconds, ' 秒');
  text(mqtt, 'clientIdPrefix', 'MQTT Client ID 前綴', 64);
  text(mqtt, 'username', 'MQTT 帳號', 128);
  text(mqtt, 'password', 'MQTT 密碼', 256);

  const params = section('globalParams');
  number(params, 'vehicleMaxSpeedKmh', '車輛最高設計車速', FOUNDATION_LIMITS.vehicleMaxSpeedKmh, ' km/h');
  number(params, 'defaultVehicleSpeedLimitKmh', '解除後恢復車速上限', FOUNDATION_LIMITS.defaultVehicleSpeedLimitKmh, ' km/h');
  if (has(params, 'vehicleMaxSpeedKmh') || has(params, 'defaultVehicleSpeedLimitKmh')) {
    const d = createDefaultSystemFoundationSettings().globalParams;
    const max = Number(params!.vehicleMaxSpeedKmh ?? d.vehicleMaxSpeedKmh);
    const restore = Number(params!.defaultVehicleSpeedLimitKmh ?? d.defaultVehicleSpeedLimitKmh);
    const [minSpeed, maxSpeed] = FOUNDATION_LIMITS.vehicleMaxSpeedKmh;
    // 最高車速本身不合理時上面已列原因，不再多列一條比較
    if (Number.isFinite(max) && max >= minSpeed && max <= maxSpeed && Number.isFinite(restore) && restore > max) {
      errors.push(`解除後恢復車速上限（${restore} km/h）不能超過車輛最高設計車速（${max} km/h）`);
    }
  }
  number(params, 'tripDelayToleranceSeconds', '班車延誤判定', FOUNDATION_LIMITS.tripDelayToleranceSeconds, ' 秒');
  number(params, 'tripMajorDelaySeconds', '班車嚴重延誤判定', FOUNDATION_LIMITS.tripMajorDelaySeconds, ' 秒');
  if (has(params, 'tripDelayToleranceSeconds') || has(params, 'tripMajorDelaySeconds')) {
    const d = createDefaultSystemFoundationSettings().globalParams;
    const tolerance = Number(params!.tripDelayToleranceSeconds ?? d.tripDelayToleranceSeconds);
    const major = Number(params!.tripMajorDelaySeconds ?? d.tripMajorDelaySeconds);
    if (Number.isFinite(tolerance) && Number.isFinite(major) && major <= tolerance) {
      errors.push(`班車嚴重延誤判定（${major} 秒）要比一般延誤判定（${tolerance} 秒）長`);
    }
  }
  return errors;
}
