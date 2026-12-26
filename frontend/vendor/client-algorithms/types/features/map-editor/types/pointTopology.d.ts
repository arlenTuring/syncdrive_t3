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
export type ControlPointLeg = {
    stationIds: string[];
    nodeIds: string[];
    lengthMeters: number;
    fromYard: boolean;
    toYard: boolean;
    startCode: string | null;
    points: {
        code: string;
        atMeters: number;
    }[];
};
export type ControlPointConflict = {
    leg: number;
    other: number;
    holdMeters: number;
    fromMeters: number;
    otherFromMeters: number;
    otherClearMeters: number;
};
export type ControlPoints = {
    signature: string;
    legs: ControlPointLeg[];
    conflicts: ControlPointConflict[];
};
export type PointTopology = {
    version: typeof POINT_TOPOLOGY_VERSION;
    nodes: PointTopologyNode[];
    edges: PointTopologyEdge[];
    controlPoints?: ControlPoints;
};
export declare function emptyPointTopology(): PointTopology;
