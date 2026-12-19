import type { MapAreaObject } from '../types/area';
import type { MapPlannedRoute } from '../types/mapFile';
export type RoutePlanningDraft = {
    routeId: string | null;
    displayName: string;
    stationIds: string[];
    groupId: string | null;
    avgTravelTimeSeconds: number | null;
    minTravelTimeSeconds: number | null;
};
export type RouteStationPoint = {
    stationId: string;
    stationName: string;
    x: number;
    y: number;
};
export declare function parsePositiveRouteSeconds(raw: unknown): number | null;
export declare function resolveRouteTravelTimesFromBody(body: Record<string, unknown>): {
    avgTravelTimeSeconds: number | null;
    minTravelTimeSeconds: number | null;
};
export declare function isRouteTravelTimePairValid(avg: number | null | undefined, min: number | null | undefined): boolean;
export declare function formatRouteTravelTimeSummary(avg: number | null | undefined, min: number | null | undefined): string | null;
export declare function isRoutePlanningDraftSavable(draft: RoutePlanningDraft): boolean;
export declare function generateNextRouteId(routes: MapPlannedRoute[]): string;
export declare function parseMapRoutes(raw: unknown): MapPlannedRoute[];
export declare function resolveDockingPointNodeMapPx(areas: MapAreaObject[], areaId: string, facilityId: string): {
    x: number;
    y: number;
} | null;
export declare function resolveFacilityDockingRouteStopMapPx(areas: MapAreaObject[], stationId: string): {
    x: number;
    y: number;
    stationName: string;
    xM: number;
    yM: number;
} | null;
export declare function resolveCrossPortalRouteStopMapPx(areas: MapAreaObject[], stationId: string): {
    x: number;
    y: number;
    stationName: string;
    xM: number;
    yM: number;
} | null;
export declare function resolveRouteStationPoints(areas: MapAreaObject[], stationIds: string[]): RouteStationPoint[];
export declare function stationDisplayLabel(areas: MapAreaObject[], stationId: string): string;
export declare function resolveRoutePathMidpointPx(pathPx: Array<{
    x: number;
    y: number;
}>): {
    x: number;
    y: number;
} | null;
