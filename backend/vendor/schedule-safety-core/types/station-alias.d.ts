export declare function collectWaypointIdsFromMapDocument(mapDocument: Record<string, unknown> | null | undefined): Set<string>;
export declare function isNonPassengerWaypointId(stationId: string, waypointIds?: ReadonlySet<string>): boolean;
export declare function buildStationAliasIndexFromMapDocument(mapDocument: Record<string, unknown> | null | undefined): Map<string, string>;
export declare function resolveMapIdFromShiftBody(body: Record<string, unknown>): string | null;
export declare function loadMapDocumentForShift(body: Record<string, unknown>): {
    mapId: string | null;
    mapDocument: Record<string, unknown> | null;
};
export declare function resolveStationAlias(stationId: string, aliasIndex: Map<string, string>, fallbackName?: string | null): string;
