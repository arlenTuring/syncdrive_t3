import type { TrackGenMerge } from './trackGenMerge';
import type { TrackGenNudge } from './trackGenNudge';
export declare const TRACKGEN_KIND_KEY = "componentKind";
export declare const TRACKGEN_KIND_VALUE = "trackGenerator";
export declare const TRACKGEN_XODR_KEY = "trackGenXodrContent";
export declare const TRACKGEN_FILE_NAME_KEY = "trackGenFileName";
export declare const TRACKGEN_RESULT_KEY = "trackGenResult";
export declare const TRACKGEN_SETTINGS_KEY = "trackGenSettings";
export declare const TRACKGEN_ROTATION_KEY = "trackGenRotationDeg";
export declare const TRACKGEN_AREA_ID_KEY = "trackGenAreaId";
export type TrackGenBlockSize = {
    trackWidthPx: number;
    metersPerBlockX: number;
    metersPerBlockY: number;
};
export declare const TRACKGEN_BLOCK_SIZE_KEY = "trackGenBlockSize";
export declare const DEFAULT_TRACKGEN_BLOCK_SIZE: TrackGenBlockSize;
export declare function getTrackGenBlockSize(parameters: Record<string, unknown> | undefined): TrackGenBlockSize;
export type TrackGenSettings = {
    lateralScale: number;
    trackWidthScale: number;
    cornerRadiusM: number;
    blockLengthM: number;
    labelSizePx: number;
    showSidings: boolean;
};
export declare const DEFAULT_TRACKGEN_SETTINGS: TrackGenSettings;
export declare function isTrackGenComponent(parameters: Record<string, unknown> | undefined): boolean;
export declare function getTrackGenXodr(parameters: Record<string, unknown> | undefined): string | null;
export declare function getTrackGenAreaId(parameters: Record<string, unknown> | undefined): string | null;
export declare function getTrackGenFileName(parameters: Record<string, unknown> | undefined): string | null;
export type TrackGenSummary = {
    nodes: number;
    edges: number;
    components: number;
    lanes: number;
    totalM: number;
};
export declare function getTrackGenSummary(parameters: Record<string, unknown> | undefined): TrackGenSummary | null;
export declare function getTrackGenSettings(parameters: Record<string, unknown> | undefined): TrackGenSettings;
export declare function defaultTrackGenParameters(): Record<string, unknown>;
export type TrackGenRecord = {
    fileName: string | null;
    rotationDeg: number | null;
    blockSize: TrackGenBlockSize;
    merges: TrackGenMerge[];
    nudges: TrackGenNudge[];
    groups: Array<{
        code: string;
        color: string;
        count: number;
    }>;
    summary: TrackGenSummary | null;
    generatedAt: string | null;
};
export declare function trackGenRecordFromBasemap(parameters: Record<string, unknown> | undefined): TrackGenRecord;
export declare function parseTrackGenRecord(raw: unknown): TrackGenRecord | undefined;
export type TrackKind = 'rect' | 'corner' | 'taper' | 'switch' | 'cross';
export declare function trackKindOfFacilityName(name: string): TrackKind | null;
