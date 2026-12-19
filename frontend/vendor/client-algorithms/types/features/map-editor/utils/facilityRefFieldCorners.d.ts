export declare const REF_FIELD_CORNERS_M = "refFieldCornersM";
export type RefFieldCornerMeters = {
    xM: number | null;
    yM: number | null;
};
export declare const REF_FIELD_CORNER_COUNT = 4;
export declare const REF_FIELD_CORNER_KEYS: readonly ["A", "B", "C", "D"];
export declare const REF_FIELD_CORNER_LABELS: readonly ["A", "B", "C", "D"];
export declare function emptyRefFieldCorners(): RefFieldCornerMeters[];
export declare function getRefFieldCorners(parameters: Record<string, unknown> | undefined): RefFieldCornerMeters[];
export declare function hasValidRefFieldCorners(parameters: Record<string, unknown> | undefined): boolean;
export declare function boundsFromRefFieldCorners(corners: RefFieldCornerMeters[]): {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
} | null;
export declare function serializeRefFieldCorners(corners: RefFieldCornerMeters[]): Array<{
    xM: number | null;
    yM: number | null;
}>;
