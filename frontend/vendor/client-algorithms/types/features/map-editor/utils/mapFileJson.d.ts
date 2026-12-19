import { type MapPixelSize } from '../constants/mapPixel';
import { type MapAreaObject } from '../types/area';
import type { MapBasemapObject } from '../types/basemap';
import type { FacilityName, FacilityObject, FacilityType } from '../types/facility';
import { type MapCreationMode, type MapFileAreaEntry, type MapFileBasemapEntry, type MapFileFacilityEntry, type MapFileV1, type MapFileV2, type MapPlannedRoute, type MapRouteGroup } from '../types/mapFile';
import type { PointTopology } from '../types/pointTopology';
export declare function migrateFacilityType(type: string): FacilityType;
export declare function migrateMisclassifiedSmartPoleEntry(entry: MapFileFacilityEntry): MapFileFacilityEntry;
export declare function migrateFacilityName(type: FacilityType, name: string): FacilityName;
export declare function recoverTrackNameFromParameters(name: FacilityName, parameters: Record<string, unknown> | undefined): FacilityName;
export declare function isMapFileV2(v: unknown): v is MapFileV2;
export declare function isMapFileV1(v: unknown): v is MapFileV1;
export type ParsedMapFile = {
    mapId: string;
    displayName: string;
    description?: string;
    version: string;
    pixelSize: MapPixelSize;
    pixelOrigin: {
        x: number;
        y: number;
    };
    areas: MapAreaObject[];
    basemaps: MapBasemapObject[];
    routeGroups: MapRouteGroup[];
    routes: MapPlannedRoute[];
    visibleRouteIds: string[];
    pointTopology: PointTopology;
    idHighWater: number;
    creationMode: MapCreationMode;
    createdAt?: string;
    updatedAt?: string;
};
export declare function parseVisibleRouteIds(raw: unknown, routes: MapPlannedRoute[]): string[];
export declare function basemapToMapEntry(b: MapBasemapObject): MapFileBasemapEntry;
export declare function parseMapFileJson(json: unknown): ParsedMapFile;
export declare function facilityToMapEntry(f: FacilityObject): MapFileFacilityEntry;
export declare function areaToMapEntry(a: MapAreaObject): MapFileAreaEntry;
export declare function buildMapFileV2(mapId: string, displayName: string, pixelSize: MapPixelSize, areas: MapAreaObject[], options?: {
    description?: string;
    version?: string;
    createdAt?: string;
    updatedAt?: string;
    pixelOrigin?: {
        x: number;
        y: number;
    };
    routes?: MapPlannedRoute[];
    routeGroups?: MapRouteGroup[];
    visibleRouteIds?: string[];
    pointTopology?: PointTopology;
    basemaps?: MapBasemapObject[];
    creationMode?: MapCreationMode;
    idHighWater?: number;
}): MapFileV2;
export declare function maxNumericIdInAreas(areas: MapAreaObject[], basemaps?: MapBasemapObject[]): number;
export declare function nextNumericIdFromAreas(areas: MapAreaObject[], basemaps?: MapBasemapObject[], highWater?: number): number;
export declare function nextNumericIdFromFacilities(facilities: FacilityObject[]): number;
export declare function flattenAreaFacilities(areas: MapAreaObject[]): FacilityObject[];
export declare function buildMapFileV1(mapId: string, displayName: string, areas: MapAreaObject[], options?: {
    description?: string;
    pixelSize?: MapPixelSize;
}): MapFileV2;
export declare function computeMapCenterMetersFromFacilities(facilities: FacilityObject[]): {
    x: number;
    y: number;
} | null;
