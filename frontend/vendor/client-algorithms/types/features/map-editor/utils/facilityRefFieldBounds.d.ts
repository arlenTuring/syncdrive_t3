export declare const REF_FIELD_X_MIN_M = "refFieldXMinM";
export declare const REF_FIELD_X_MAX_M = "refFieldXMaxM";
export declare const REF_FIELD_Y_MIN_M = "refFieldYMinM";
export declare const REF_FIELD_Y_MAX_M = "refFieldYMaxM";
export type RefFieldBoundsMeters = {
    xMinM: number | null;
    xMaxM: number | null;
    yMinM: number | null;
    yMaxM: number | null;
};
export declare const ZERO_REF_FIELD_BOUNDS_PARAMETERS: Record<string, number>;
export declare function defaultRefFieldBoundsParameters(): Record<string, null>;
export declare function isZeroRefFieldBoundsSpan(parameters: Record<string, unknown> | undefined): boolean;
export declare function getRefFieldBounds(parameters: Record<string, unknown> | undefined): RefFieldBoundsMeters;
export declare function patchRefFieldBounds(parameters: Record<string, unknown> | undefined, patch: Partial<Record<keyof RefFieldBoundsMeters, number | null>>): Record<string, unknown>;
export declare function refFieldBoundsSpanMeters(bounds: RefFieldBoundsMeters): {
    w: number;
    h: number;
} | null;
export declare function hasValidRefFieldBounds(parameters: Record<string, unknown> | undefined): boolean;
export declare function describeRefFieldBoundsIssue(parameters: Record<string, unknown> | undefined): string | null;
export declare function normalizeRefFieldBoundsParameters(parameters: Record<string, unknown> | undefined): Record<string, unknown> | null;
export declare function getValidRefFieldBounds(parameters: Record<string, unknown> | undefined): {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
} | null;
export declare function refFieldSubslotCenterMeters(bounds: {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
}, subIndex: number, capacity: number, options?: {
    splitAxis?: 'auto' | 'x' | 'y';
}): {
    xM: number;
    yM: number;
};
