import type { FacilityName, FacilityType } from '../types/facility';
export declare const REF_FIELD_POINT_FACILITY_TYPES: FacilityType[];
export declare const REF_FIELD_BOUNDS_FACILITY_TYPES: FacilityType[];
export declare function usesRefFieldPoint(type: FacilityType): boolean;
export declare function usesRefFieldBounds(type: FacilityType): boolean;
export declare function defaultRefFieldParametersForType(type: FacilityType, _options?: {
    customName?: string;
    segmentId?: string;
}): Record<string, number | null>;
export declare function ensureRefFieldParametersForExport(type: FacilityType, parameters: Record<string, unknown> | undefined, name?: FacilityName): Record<string, unknown>;
