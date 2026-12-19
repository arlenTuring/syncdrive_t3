import { type MapAreaObject, type MapPixelOrigin, type MapPixelSize } from '../types/area';
import type { MapBasemapObject } from '../types/basemap';
import type { MapFileV2, MapPlannedRoute, MapRouteGroup } from '../types/mapFile';
import type { PointTopology } from '../types/pointTopology';
import { type ParsedMapFile } from './mapFileJson';
export { mergeBuiltinRefreshPreservingEditorData } from './mergeBuiltinRefFields';
export declare const MAP_LIBRARY_STORAGE_KEY = "syncdrive-map-library-v1";
export declare const DEFAULT_MAP_VERSION = "v0.0.1";
export type MapLibraryEntry = {
    libraryId: string;
    displayName: string;
    version: string;
    pixelSize: MapPixelSize;
    createdAt: string;
    updatedAt: string;
    builtinId?: string;
    publishState?: 'pending' | 'published';
    mapDocument: MapFileV2;
};
export declare function readMapLibrary(): MapLibraryEntry[];
export declare function writeMapLibrary(entries: MapLibraryEntry[]): void;
export declare function refreshStaleBuiltinMapEntries(entries: MapLibraryEntry[]): Promise<{
    entries: MapLibraryEntry[];
    refreshed: number;
}>;
export declare function hydrateMapLibraryFromBackend(): Promise<{
    entries: MapLibraryEntry[];
    online: boolean;
}>;
export declare function ensureMapLibrarySeeded(): Promise<MapLibraryEntry[]>;
export declare function getMapLibraryEntry(libraryId: string): MapLibraryEntry | null;
export declare function findMapLibraryEntryByMapId(mapId: string): MapLibraryEntry | null;
export declare function entryToParsed(entry: MapLibraryEntry): ParsedMapFile;
export declare function createBlankMapEntry(pixelSize: MapPixelSize, displayName?: string): MapLibraryEntry;
export declare function createTrackGenMapEntry(pixelSize: MapPixelSize, displayName?: string): MapLibraryEntry;
export declare function duplicateMapEntry(entries: MapLibraryEntry[], sourceLibraryId: string): MapLibraryEntry | null;
export declare function importMapEntryFromServer(parsed: ParsedMapFile, mapId: string): MapLibraryEntry;
export declare function importMapEntryFromParsed(parsed: ParsedMapFile): MapLibraryEntry;
export declare function renameMapLibraryEntry(entries: MapLibraryEntry[], libraryId: string, displayName: string): MapLibraryEntry[];
export declare function deleteMapLibraryEntry(entries: MapLibraryEntry[], libraryId: string): MapLibraryEntry[];
export declare function upsertMapLibraryEntry(entries: MapLibraryEntry[], entry: MapLibraryEntry): MapLibraryEntry[];
export declare function saveEditorStateToLibraryEntry(entry: MapLibraryEntry, meta: {
    displayName: string;
    version: string;
    pixelSize: MapPixelSize;
    pixelOrigin: MapPixelOrigin;
}, areas: MapAreaObject[], routes?: MapPlannedRoute[], routeGroups?: MapRouteGroup[], pointTopology?: PointTopology, visibleRouteIds?: readonly string[], basemaps?: MapBasemapObject[], issuedIdHighWater?: number): MapLibraryEntry;
export declare function resolveMapJsonByMapId(mapId: string): Promise<{
    json: unknown;
    source: 'library' | 'official' | 'builtin';
} | null>;
export declare function parseMapDocumentForPlatform(mapId: string, document: unknown): Promise<ParsedMapFile>;
export declare function resolveParsedMapForPlatform(mapId: string): Promise<ParsedMapFile | null>;
export declare function restoreBuiltinMapLibraryEntries(): Promise<number>;
export declare function formatMapLibraryDate(iso: string): string;
