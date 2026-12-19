import type { MapAreaObject } from '../types/area';
import type { PointTopology } from '../types/pointTopology';
export type TopologyStationLegBreakdown = {
    fromStationId: string;
    toStationId: string;
    fromNodeId: string | null;
    toNodeId: string | null;
    nodePath: string[];
    edgeIds: string[];
    minTravelTimeSeconds: number | null;
    avgTravelTimeSeconds: number | null;
    distanceMeters: number | null;
    pathFound: boolean;
    metricsComplete: boolean;
    message: string | null;
};
export type TopologyRouteTravelBreakdown = {
    legs: TopologyStationLegBreakdown[];
    totalMinTravelTimeSeconds: number | null;
    totalAvgTravelTimeSeconds: number | null;
    totalDistanceMeters: number | null;
    pathsComplete: boolean;
    timesComplete: boolean;
    warnings: string[];
};
export declare function resolveTopologyDockingNodeId(topology: PointTopology, areas: MapAreaObject[], stationId: string): string | null;
export declare function findDirectedTopologyPath(topology: PointTopology, fromNodeId: string, toNodeId: string): {
    nodeIds: string[];
    edgeIds: string[];
} | null;
export declare function buildTopologyStationLegBreakdown(topology: PointTopology, areas: MapAreaObject[], fromStationId: string, toStationId: string): TopologyStationLegBreakdown;
export declare function buildTopologyRouteTravelBreakdown(topology: PointTopology, areas: MapAreaObject[], stationIds: string[]): TopologyRouteTravelBreakdown;
export declare function formatTopologyLegSummary(leg: TopologyStationLegBreakdown): string;
export declare function isTopologyRouteCombinationValid(topology: PointTopology, areas: MapAreaObject[], stationIds: string[]): boolean;
export declare function isTopologyRoutePathConnected(topology: PointTopology, areas: MapAreaObject[], stationIds: string[]): boolean;
export type TopologyRouteAppendOption = {
    stationId: string;
    stationName: string;
    kind: 'docking' | 'facility-docking' | 'waypoint' | 'cross-waypoint';
    reason?: string;
};
export type TopologyRouteAppendPartition = {
    selectable: TopologyRouteAppendOption[];
    disabled: TopologyRouteAppendOption[];
};
export declare function partitionStationsForTopologyRouteAppend(_topology: PointTopology, areas: MapAreaObject[], currentStationIds: string[]): TopologyRouteAppendPartition;
export declare function canAppendStationToTopologyRoute(topology: PointTopology, areas: MapAreaObject[], currentStationIds: string[], candidateStationId: string): boolean;
