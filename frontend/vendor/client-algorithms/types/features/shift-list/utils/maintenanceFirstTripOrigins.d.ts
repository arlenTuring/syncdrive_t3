import type { PointTopology } from '../../map-editor/types/pointTopology';
export type MaintenanceFacilityExit = {
    nodeId: string;
    label: string;
    deadheadSeconds: number;
};
export type MaintenanceFirstTripOrigin = {
    stationId: string;
    label: string;
    deadheadSeconds: number;
    facilityNodeIds: string[];
    facilityLabels: string[];
    facilities: MaintenanceFacilityExit[];
};
export declare function buildMaintenanceFirstTripOriginsFromTopology(topology: PointTopology | null | undefined): MaintenanceFirstTripOrigin[];
export declare function findFirstTripOriginForStation(origins: MaintenanceFirstTripOrigin[], stationId: string | null | undefined): MaintenanceFirstTripOrigin | null;
export declare function preferFirstTripOriginForRow(origins: MaintenanceFirstTripOrigin[], rowIndex: number): MaintenanceFirstTripOrigin | null;
export type MaintenanceBodySectionKey = 'preTrip' | 'charging' | 'carWash' | 'maintenance' | 'mobile' | 'maneuver';
export declare function extractFacilityMapCodes(maintenanceBody: Record<string, unknown> | null | undefined, sectionKey: MaintenanceBodySectionKey): string[];
export declare function extractPreTripFacilityMapCodes(maintenanceBody: Record<string, unknown> | null | undefined): string[];
export declare function resolveExitStationIdsForFacilityCodes(origins: MaintenanceFirstTripOrigin[], codes: string[]): string[];
export declare function resolvePreferredExitStationId(origins: MaintenanceFirstTripOrigin[], codes: string[]): string | null;
export declare function resolveInspectionExitStationId(origins: MaintenanceFirstTripOrigin[], maintenanceBody: Record<string, unknown> | null | undefined): string | null;
export declare function resolveYardExitStationIdsForSection(origins: MaintenanceFirstTripOrigin[], maintenanceBody: Record<string, unknown> | null | undefined, section: MaintenanceBodySectionKey): string[];
export declare function resolveServicingExitStationIds(origins: MaintenanceFirstTripOrigin[], maintenanceBody: Record<string, unknown> | null | undefined): string[];
export declare function resolveRotationOffsetForExitStation(passengerRoutes: Array<{
    stationIds: string[];
}>, exitStationId: string | null | undefined): number | null;
