export declare const SYSTEM_FOUNDATION_SETTINGS_KEY = "system.foundation.settings";
export type LocaleSettings = {
    uiLocale: 'zh-TW' | 'en-US';
    timeZone: string;
};
export type NtpSettings = {
    primaryServer: string;
    backupServer: string;
    syncInterval: '15m' | '1h' | '6h' | '12h' | '24h';
    maxDriftMs: number;
    lastSyncAt: string | null;
    currentOffsetMs: number | null;
};
export type SslSettings = {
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
    password: string;
};
export type GlobalParamSettings = {
    vehicleMaxSpeedKmh: number;
    defaultVehicleSpeedLimitKmh: number;
    tripDelayToleranceSeconds: number;
    tripMajorDelaySeconds: number;
    controlPointsDisabled: boolean;
};
export type SystemFoundationSettings = {
    locale: LocaleSettings;
    ntp: NtpSettings;
    ssl: SslSettings;
    security: SecuritySettings;
    mqtt: MqttSettings;
    globalParams: GlobalParamSettings;
};
export type FoundationSectionId = 'locale' | 'ntp' | 'ssl' | 'security' | 'mqtt' | 'globalParams';
export declare function createDefaultSystemFoundationSettings(): SystemFoundationSettings;
export declare function normalizeSystemFoundationSettings(raw: unknown): SystemFoundationSettings;
export declare function isValidTimeZone(value: unknown): value is string;
export declare const FOUNDATION_LIMITS: {
    readonly ntpMaxDriftMs: readonly [1, 60000];
    readonly mqttBrokerPort: readonly [1, 65535];
    readonly mqttKeepaliveSeconds: readonly [10, 600];
    readonly tripDelayToleranceSeconds: readonly [0, 3600];
    readonly tripMajorDelaySeconds: readonly [0, 3600];
    readonly vehicleMaxSpeedKmh: readonly [1, 200];
    readonly defaultVehicleSpeedLimitKmh: readonly [1, 200];
};
export declare function foundationSettingsErrors(raw: unknown): string[];
