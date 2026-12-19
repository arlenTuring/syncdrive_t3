export type TrackGenGroup = {
    id: string;
    code: string;
    color: string;
    members: string[];
};
export declare const CROSS_PARTS: readonly ["up", "down"];
export declare const CROSS_DIAG_PARTS: readonly ["diagUp", "diagDown"];
export declare const SWITCH_PARTS: readonly ["straight", "branch"];
export type TrackGenPart = (typeof CROSS_PARTS)[number] | (typeof CROSS_DIAG_PARTS)[number] | (typeof SWITCH_PARTS)[number];
export declare function partsOfKind(kind: string): readonly TrackGenPart[] | null;
export declare function memberKey(shapeName: string, part?: TrackGenPart | null): string;
export declare function splitMemberKey(key: string): {
    name: string;
    part: TrackGenPart | null;
};
export declare const MAX_GROUP_MEMBERS = 99;
export declare function normalizeGroupCode(raw: string): string;
export declare function trackGenGroupLabel(code: string, order: number): string;
export declare const TRACK_GEN_GROUP_COLORS: readonly ["#3f6212", "#7c2d12", "#1e3a5f", "#4c1d95", "#134e4a", "#831843"];
export declare function trackGenGroupIndex(groups: TrackGenGroup[]): Map<string, {
    code: string;
    color: string;
    order: number;
    groupId: string;
}>;
