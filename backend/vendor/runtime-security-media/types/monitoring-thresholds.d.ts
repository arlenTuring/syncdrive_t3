export declare const MONITORING_THRESHOLDS_SETTING_KEY = "system.health.monitoring_thresholds";
export type ThresholdMetricKey = 'cpuUsage' | 'cpuTemp' | 'memoryUsage' | 'diskFree';
export type ThresholdCondition = {
    id: string;
    min: number;
    max: number;
    message: string;
};
export type MetricThresholdConfig = {
    notifyeeIds: string[];
    conditions: ThresholdCondition[];
};
export type MonitoringThresholdSettings = Record<ThresholdMetricKey, MetricThresholdConfig>;
export declare function createDefaultMonitoringThresholds(): MonitoringThresholdSettings;
export declare function normalizeMonitoringThresholds(raw: unknown): MonitoringThresholdSettings;
export declare function resolveWarnThreshold(config: MetricThresholdConfig | undefined, fallback: number, mode?: 'above-min' | 'below-max'): number;
