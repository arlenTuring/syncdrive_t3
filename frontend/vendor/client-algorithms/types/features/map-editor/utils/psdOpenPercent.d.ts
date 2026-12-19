import type { PSDState } from '../types/facility';
import type { MqttLiveEntry } from '../live/mqttLiveTypes';
export declare const DEFAULT_PSD_OPEN_PERCENT_KEY = "openPercent";
export declare function normalizeOpenPercentPercent(raw: number): number;
export declare function normalizeOpenPercent(raw: number): number;
export declare function parseOpenPercentFromPayload(o: Record<string, unknown>, preferredKey?: string): number | undefined;
export declare function psdStateToOpenPercent(state: PSDState | string): number;
export declare function openPercentToPsdState(pct: number, alarm: boolean): PSDState;
export declare function resolvePsdAlarm(o: Record<string, unknown>, fallbackState: PSDState): boolean;
export type PsdFacilityLike = {
    currentState: string;
    parameters?: Record<string, unknown>;
};
export declare function resolvePsdDisplay(facility: PsdFacilityLike, mqttLive?: MqttLiveEntry): {
    openPercent: number;
    alarm: boolean;
};
