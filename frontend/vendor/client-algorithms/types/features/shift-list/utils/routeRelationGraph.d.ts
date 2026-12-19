type RouteLike = {
    instanceId?: string;
    routeId: string;
    stationIds: string[];
    stationDwells: Array<{
        stationId: string;
        stationName: string;
    }>;
    avgTravelTimeSeconds: number | null;
    minTravelTimeSeconds: number | null;
};
export type ShiftRouteRelationNode = {
    instanceId: string;
    x: number;
    y: number;
};
export type ShiftRouteRelationNextKind = 'priority' | 'secondary';
export type ShiftRouteRelationLink = {
    id: string;
    fromInstanceId: string;
    toInstanceId: string;
    nextKind?: ShiftRouteRelationNextKind;
};
export declare function resolveRouteRelationNextKind(link: Pick<ShiftRouteRelationLink, 'nextKind'> | null | undefined): ShiftRouteRelationNextKind;
export type ShiftRouteRelationGraph = {
    nodes: ShiftRouteRelationNode[];
    links: ShiftRouteRelationLink[];
};
export declare const EMPTY_ROUTE_RELATION_GRAPH: ShiftRouteRelationGraph;
export declare const ROUTE_RELATION_TILE: {
    readonly width: 148;
    readonly height: 78;
};
export declare function createRouteRelationLinkId(fromInstanceId: string, toInstanceId: string): string;
export declare function emptyShiftRouteRelationGraph(): ShiftRouteRelationGraph;
export declare function parseShiftRouteRelationGraph(raw: unknown): ShiftRouteRelationGraph;
export declare function syncRouteRelationGraphWithRoutes(graph: ShiftRouteRelationGraph | null | undefined, routes: RouteLike[]): ShiftRouteRelationGraph;
export declare function pruneRouteRelationLinksByJunction(graph: ShiftRouteRelationGraph, routes: RouteLike[]): {
    graph: ShiftRouteRelationGraph;
    removed: number;
};
export declare function updateRouteRelationNodePosition(graph: ShiftRouteRelationGraph, instanceId: string, x: number, y: number): ShiftRouteRelationGraph;
export declare function addRouteRelationLink(graph: ShiftRouteRelationGraph, fromInstanceId: string, toInstanceId: string): ShiftRouteRelationGraph;
export declare function removeRouteRelationLink(graph: ShiftRouteRelationGraph, linkId: string): ShiftRouteRelationGraph;
export declare function updateRouteRelationLinkNextKind(graph: ShiftRouteRelationGraph, linkId: string, nextKind: ShiftRouteRelationNextKind): ShiftRouteRelationGraph;
export declare function reconnectRouteRelationLink(graph: ShiftRouteRelationGraph, linkId: string, end: 'from' | 'to', newInstanceId: string): ShiftRouteRelationGraph;
export declare function reverseRouteRelationLink(graph: ShiftRouteRelationGraph, linkId: string): ShiftRouteRelationGraph;
export declare function resolveRouteOriginStation(route: RouteLike): {
    stationId: string;
    stationName: string;
} | null;
export declare function resolveRouteTerminalStation(route: RouteLike): {
    stationId: string;
    stationName: string;
} | null;
export declare function isRouteRelationJunctionMatched(from: RouteLike, to: RouteLike): boolean;
export declare function resolveLinkedRouteTravelTotals(from: RouteLike, to: RouteLike): {
    minSeconds: number | null;
    avgSeconds: number | null;
};
export {};
