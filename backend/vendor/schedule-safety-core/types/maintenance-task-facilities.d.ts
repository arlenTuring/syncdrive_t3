export declare const EQUIPMENT_SECTION_KEYS: readonly ["preTrip", "charging", "carWash", "maintenance", "mobile", "maneuver"];
export type MapFacilityRef = {
    id: string;
    name: string;
};
export type FacilityIndex = {
    mapId: string;
    byId: Map<string, MapFacilityRef>;
    byName: Map<string, string>;
    byLegacyName: Map<string, string>;
};
export declare function buildFacilityIndex(mapId: string, mapDocument: Record<string, unknown> | null, legacyStationNames?: Array<{
    name: string;
    stationId: string;
}>): FacilityIndex;
export type FacilityResolution = {
    body: Record<string, unknown>;
    unresolved: Array<{
        section: string;
        mapCode: string;
        equipmentId: string | null;
    }>;
};
export declare function resolveTaskFacilities(body: Record<string, unknown>, index: FacilityIndex, options?: {
    annotate?: boolean;
}): FacilityResolution;
