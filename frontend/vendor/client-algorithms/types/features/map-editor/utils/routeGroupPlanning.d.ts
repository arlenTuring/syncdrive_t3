import type { MapPlannedRoute, MapRouteGroup } from '../types/mapFile';
export type RouteGroupSection = {
    group: MapRouteGroup;
    routes: MapPlannedRoute[];
};
export declare function generateNextRouteGroupId(groups: MapRouteGroup[]): string;
export declare function parseMapRouteGroups(raw: unknown): MapRouteGroup[];
export declare function ensureRouteGroupsForRoutes(routes: MapPlannedRoute[], groups: MapRouteGroup[]): MapRouteGroup[];
export declare function findRouteGroupForRoute(groups: MapRouteGroup[], routeId: string): MapRouteGroup | null;
export declare function removeRouteFromAllGroups(groups: MapRouteGroup[], routeId: string): MapRouteGroup[];
export declare function assignRouteToGroup(groups: MapRouteGroup[], routeId: string, groupId: string | null): MapRouteGroup[];
export declare function organizeRoutesByGroups(groups: MapRouteGroup[], routes: MapPlannedRoute[]): {
    sections: RouteGroupSection[];
    ungrouped: MapPlannedRoute[];
};
