export declare const REF_FIELD_X_M = "refFieldXM";
export declare const REF_FIELD_Y_M = "refFieldYM";
export type RefFieldPositionMeters = {
    xM: number | null;
    yM: number | null;
};
export declare function defaultRefFieldPositionParameters(): Record<string, null>;
export declare function getRefFieldPosition(parameters: Record<string, unknown> | undefined): RefFieldPositionMeters;
export declare function patchRefFieldPosition(parameters: Record<string, unknown> | undefined, patch: Partial<RefFieldPositionMeters>): Record<string, unknown>;
export declare function hasValidRefFieldPosition(parameters: Record<string, unknown> | undefined): boolean;
