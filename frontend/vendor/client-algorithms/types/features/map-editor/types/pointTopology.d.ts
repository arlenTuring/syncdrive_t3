export declare const POINT_TOPOLOGY_VERSION: 1;
export type PointTopologyNodeKind = 'docking' | 'waypoint' | 'facility' | 'facility-docking' | 'cross-waypoint';
export type PointTopologyNode = {
    id: string;
    kind: PointTopologyNodeKind;
    label: string;
    stationId?: string;
    x: number;
    y: number;
    color: string;
};
export type PointTopologyEdge = {
    id: string;
    fromNodeId: string;
    toNodeId: string;
    minTravelTimeSeconds: number | null;
    avgTravelTimeSeconds: number | null;
    distanceMeters: number | null;
    curveOffsetX?: number | null;
    curveOffsetY?: number | null;
};
export type PointTopology = {
    version: typeof POINT_TOPOLOGY_VERSION;
    nodes: PointTopologyNode[];
    edges: PointTopologyEdge[];
    conflictNodeRatios?: Record<string, number>;
};
export declare function emptyPointTopology(): PointTopology;
