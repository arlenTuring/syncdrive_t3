import type { PointTopology } from '../../map-editor/types/pointTopology';
import { type MaintenanceFirstTripOrigin } from './maintenanceFirstTripOrigins';
import { type ShiftScheduleStationLegTravel } from './stationLegTravel';
export type ShiftRouteOption = {
    routeId: string;
    label: string;
    stationPathLabel: string;
    stationIds: string[];
    stationNames: string[];
    stationDwellRequired?: boolean[];
    avgTravelTimeSeconds: number | null;
    minTravelTimeSeconds: number | null;
    stationLegTravels: ShiftScheduleStationLegTravel[];
};
export type ShiftRouteGroupCatalogItem = {
    groupId: string;
    groupName: string;
    routes: ShiftRouteOption[];
};
export type ShiftRouteGroupMapOption = {
    mapId: string;
    displayName: string;
};
export type ShiftLocationOption = {
    value: string;
    label: string;
};
export declare function isTrackLocationId(value: string): boolean;
export declare function loadShiftRouteGroupCatalog(preferredMapId?: string): Promise<{
    mapId: string;
    mapDisplayName: string;
    groups: ShiftRouteGroupCatalogItem[];
    availableMaps: ShiftRouteGroupMapOption[];
    firstTripOrigins: MaintenanceFirstTripOrigin[];
    pointTopology: PointTopology;
    trackLocations: ShiftLocationOption[];
}>;
