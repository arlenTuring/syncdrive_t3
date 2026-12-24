import type { MapAreaObject } from '../types/area';
import type { MapPlannedRoute } from '../types/mapFile';
import type { PointTopology } from '../types/pointTopology';
export type ConflictNode = {
    id: string;
    xM: number;
    yM: number;
};
export type ConflictNodePass = {
    key: string;
    nodeId: string;
    topologyNodeIds: string[];
    lengthMeters: number;
    distanceMeters: number;
    autoRatio: number;
    ratio: number;
    legSeconds: number | null;
    earliestSeconds: number | null;
    edgeId: string;
    edgeRatio: number;
};
export type ConflictNodeMap = {
    nodes: ConflictNode[];
    passes: ConflictNodePass[];
};
export declare function buildConflictNodes(areas: MapAreaObject[], routes: readonly MapPlannedRoute[], topology: PointTopology): ConflictNodeMap;
