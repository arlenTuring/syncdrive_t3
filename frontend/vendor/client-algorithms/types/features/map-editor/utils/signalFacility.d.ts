import type { MqttLiveEntry } from '../live/mqttLiveTypes';
import type { FacilityObject } from '../types/facility';
import type { LabelPlacement } from './facilityLabelStyle';
import { type RuleOperator } from './mqttRuleMatch';
export declare const SIGNAL_MOUNT_DIRECTIONS: readonly ["up", "down", "left", "right"];
export type SignalMountDirection = (typeof SIGNAL_MOUNT_DIRECTIONS)[number];
export declare const SIGNAL_LAMPS: readonly ["green", "red", "offline"];
export type SignalLamp = (typeof SIGNAL_LAMPS)[number];
export declare const TRAFFIC_SIGNAL_ICONS_BASE = "/map-editor-icons/traffic-signals";
export type SignalIconRule = {
    fieldPath: string;
    operator: RuleOperator;
    compareValue: string;
    lamp: SignalLamp;
};
export type SignalFacilityParameters = {
    mountDirection?: SignalMountDirection;
    defaultLamp?: SignalLamp;
    iconRules?: SignalIconRule[];
};
export type SignalDisplayInfo = {
    mountDirection: SignalMountDirection;
    lamp: SignalLamp;
    iconUrl: string;
};
export declare function parseSignalMountDirection(raw: unknown): SignalMountDirection;
export declare function parseSignalLamp(raw: unknown): SignalLamp | null;
export declare function signalIconUrl(lamp: SignalLamp, mount: SignalMountDirection): string;
export declare function parseSignalIconRules(raw: unknown): SignalIconRule[];
export declare function resolveSignalLamp(f: FacilityObject, mqttLive?: MqttLiveEntry): SignalLamp;
export declare function labelPlacementFromSignalMount(mount: SignalMountDirection): LabelPlacement;
export declare function signalLabelFlexClass(mount: SignalMountDirection): string;
export declare function resolveSignalDisplay(f: FacilityObject, mqttLive?: MqttLiveEntry): SignalDisplayInfo;
