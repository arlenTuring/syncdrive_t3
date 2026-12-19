import type { MapLibraryEntry } from '../utils/mapLibraryStorage';
export type MapLibraryBackendStatus = {
    activeMapId: string;
    activeLibraryId: string | null;
    activeDisplayName: string | null;
    maps: Array<{
        mapId: string;
        libraryId: string;
        displayName: string;
        version: string;
        updatedAt: string | null;
        routeCount?: number;
    }>;
};
export declare function fetchMapLibraryBackendStatus(): Promise<MapLibraryBackendStatus | null>;
export declare function publishMapLibraryEntryToBackend(entry: MapLibraryEntry): Promise<{
    ok: boolean;
    mapId: string;
}>;
export declare function setActiveMapLibraryEntry(entry: MapLibraryEntry): Promise<{
    ok: boolean;
    mapId: string;
    error?: string;
}>;
export type MapActivationIssue = {
    code: string;
    message: string;
};
export type MapActivationCheck = {
    mapId: string;
    displayName: string | null;
    alreadyActive: boolean;
    currentActive: {
        mapId: string;
        displayName: string | null;
    };
    routeCount: number;
    stationCount: number;
    deployedShift: {
        shiftId: string;
        shiftName: string;
    } | null;
    blockers: MapActivationIssue[];
    warnings: MapActivationIssue[];
    canActivate: boolean;
};
export declare function checkMapActivation(entry: MapLibraryEntry): Promise<{
    ok: true;
    check: MapActivationCheck;
} | {
    ok: false;
    error: string;
}>;
export declare function activateMapLibraryEntry(entry: MapLibraryEntry): Promise<{
    ok: true;
    mapId: string;
} | {
    ok: false;
    error: string;
    check?: MapActivationCheck;
}>;
export declare function isMapLibraryEntryActive(entry: MapLibraryEntry, activeMapId: string | null, activeLibraryId: string | null): boolean;
export declare function fetchPublishedMapDocument(mapId: string): Promise<unknown | null>;
export type PublishedMapSummary = {
    mapId: string;
    libraryId: string;
    displayName: string;
    version?: string;
    updatedAt?: string;
    routeCount?: number;
};
export declare function fetchPublishedMapList(): Promise<{
    maps: PublishedMapSummary[];
    activeMapId: string | null;
}>;
export declare function deletePublishedMap(mapId: string): Promise<{
    ok: boolean;
    error?: string;
}>;
