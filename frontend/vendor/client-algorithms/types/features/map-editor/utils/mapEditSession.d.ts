import type { MapAreaObject, MapPixelOrigin, MapPixelSize } from '../types/area';
import type { MapBasemapObject } from '../types/basemap';
import type { MapCreationMode, MapPlannedRoute, MapRouteGroup } from '../types/mapFile';
import type { PointTopology } from '../types/pointTopology';
export type LoadedMapMetaSnapshot = {
    libraryId: string;
    mapId: string;
    displayName: string;
    version: string;
    pixelSize: MapPixelSize;
    pixelOrigin: MapPixelOrigin;
    creationMode?: MapCreationMode;
};
export type EditSessionSnapshot = {
    areas: MapAreaObject[];
    basemaps: MapBasemapObject[];
    routeGroups: MapRouteGroup[];
    routes: MapPlannedRoute[];
    pointTopology: PointTopology;
    nextNumericId: number;
    loadedMapMeta: LoadedMapMetaSnapshot;
};
export declare function isEditSessionDirty(baseline: EditSessionSnapshot | null, areas: MapAreaObject[], basemaps: MapBasemapObject[], routeGroups: MapRouteGroup[], routes: MapPlannedRoute[], pointTopology: PointTopology, nextNumericId: number, loadedMapMeta: LoadedMapMetaSnapshot): boolean;
