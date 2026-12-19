import type { PointTopology, PointTopologyEdge } from '../../map-editor/types/pointTopology';
export type TopologyPath = {
    nodeIds: string[];
    edges: PointTopologyEdge[];
    minSeconds: number;
    avgSeconds: number;
};
export declare function edgeHasTravelTime(edge: PointTopologyEdge): boolean;
export declare function edgeSeconds(edge: PointTopologyEdge, prefer: 'avg' | 'min'): number;
export declare function findTopologyPath(topology: PointTopology | null | undefined, fromNodeId: string, toNodeId: string, options?: {
    blockedNodeIds?: ReadonlySet<string>;
    maxHops?: number;
    allowMissingTime?: boolean;
}): TopologyPath | null;
export type TopologyEdgeRef = {
    fromNodeId: string;
    toNodeId: string;
    fromLabel: string;
    toLabel: string;
};
export declare function findTopologyPaths(topology: PointTopology | null | undefined, fromNodeId: string, toNodeId: string, limit?: number): TopologyPath[];
export declare function listTopologyTravelTimeGaps(topology: PointTopology | null | undefined): {
    missing: TopologyEdgeRef[];
    explicitZero: TopologyEdgeRef[];
};
export declare function missingTravelTimeEdgesBetween(topology: PointTopology | null | undefined, fromNodeId: string, toNodeId: string, options?: {
    blockedNodeIds?: ReadonlySet<string>;
    maxHops?: number;
}): TopologyEdgeRef[] | null;
export declare function explainTopologyPathGap(topology: PointTopology | null | undefined, fromNodeId: string, toNodeId: string, options?: {
    blockedNodeIds?: ReadonlySet<string>;
    maxHops?: number;
}): string | null;
