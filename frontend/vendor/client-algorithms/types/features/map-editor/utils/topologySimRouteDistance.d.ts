import type { MapAreaObject } from '../types/area';
import type { MapPlannedRoute, MapRoutePathWaypoint } from '../types/mapFile';
import type { PointTopology, PointTopologyNode } from '../types/pointTopology';
export type SimRouteDistanceSource = 'pathWaypoints' | 'trackPreview';
export type SimRouteDistanceEstimate = {
    distanceMeters: number;
    source: SimRouteDistanceSource;
    routeId: string;
    routeDisplayName: string;
};
export declare function topologyNodeRouteCodes(node: PointTopologyNode): Set<string>;
export declare function extractDirectSimPathSpan(waypoints: readonly MapRoutePathWaypoint[], fromCodes: Set<string>, toCodes: Set<string>): MapRoutePathWaypoint[] | null;
export declare function estimateTopologyEdgeDistanceFromSimRoutes(fromNode: PointTopologyNode, toNode: PointTopologyNode, routes: readonly MapPlannedRoute[], areas: MapAreaObject[], pointTopology?: PointTopology | null): SimRouteDistanceEstimate | null;
