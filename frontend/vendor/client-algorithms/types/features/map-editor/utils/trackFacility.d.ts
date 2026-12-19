import type { MqttLiveEntry } from '../live/mqttLiveTypes';
import type { FacilityObject } from '../types/facility';
export declare const DEFAULT_ORDINARY_TRACK_FILL_COLOR = "#191F2F";
export declare const DEFAULT_TRACK_FRAME_STROKE_COLOR = "#05070a";
export declare const DEFAULT_TRACK_FRAME_STROKE_WIDTH_PX = 1;
export type TrackColorRule = {
    fieldPath: string;
    operator: 'eq' | 'gt' | 'lt';
    compareValue: string;
    color: string;
};
export type TrackFacilityParameters = {
    defaultFillColor?: string;
    colorRules?: TrackColorRule[];
};
export declare function parseTrackColorRules(raw: unknown): TrackColorRule[];
export declare function resolveTrackFillColor(f: FacilityObject, mqttLive?: MqttLiveEntry): string;
export declare const TRACK_FILL_OPACITY_KEY = "trackFillOpacity";
export declare function getTrackFillOpacity(f: FacilityObject): number;
export declare function withFillOpacity(color: string, opacity: number): string;
