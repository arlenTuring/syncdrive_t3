export declare const DEFAULT_MAP_EXTENT_WIDTH_METERS = 960;
export declare const DEFAULT_MAP_EXTENT_HEIGHT_METERS = 420;
export declare const MIN_MAP_EXTENT_METERS = 10;
export declare const MAX_MAP_EXTENT_METERS = 100000;
export type MapExtentMeters = {
    width: number;
    height: number;
};
export declare function defaultMapExtentMeters(): MapExtentMeters;
export declare function clampMapExtentMeters(raw: {
    width: unknown;
    height: unknown;
}): MapExtentMeters;
export declare function mapWorldSizeFromExtent(extent: MapExtentMeters): {
    widthM: number;
    heightM: number;
    worldW: number;
    worldH: number;
};
