import type { MqttLiveEntry } from '../live/mqttLiveTypes';
import type { FacilityObject, FacilityFacility } from '../types/facility';
export type FacilityColorRule = {
    fieldPath: string;
    operator: 'eq' | 'gt' | 'lt';
    compareValue: string;
    color: string;
};
export type FacilityAreaParameters = {
    purpose?: string;
    remarks?: string;
    defaultFillColor?: string;
    colorRules?: FacilityColorRule[];
    iconDisplay?: 'none' | 'builtin' | 'custom';
    customIconUrl?: string;
};
export declare function isFacilityFacility(f: FacilityObject): f is FacilityFacility;
export declare function getFacilityParameters(f: FacilityObject): FacilityAreaParameters;
export declare function parseFacilityColorRules(raw: unknown): FacilityColorRule[];
export declare function getComponentPurpose(f: FacilityObject): string;
export declare function getFacilityPurpose(f: FacilityObject): string;
export declare function getFacilityRemarks(f: FacilityObject): string;
export declare function resolveFacilityLiveValue(f: FacilityObject, mqttLive?: MqttLiveEntry): string;
export declare function resolveFacilityFillColor(f: FacilityObject, mqttLive?: MqttLiveEntry): string;
export type FacilityDisplayInfo = {
    remarks: string;
    liveValue: string;
    fillColor: string;
    colorRules: FacilityColorRule[];
};
export declare function resolveFacilityDisplay(f: FacilityObject, mqttLive?: MqttLiveEntry): FacilityDisplayInfo;
