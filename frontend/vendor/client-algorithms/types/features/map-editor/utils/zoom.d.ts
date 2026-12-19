export declare const ZOOM_LEVEL_COUNT = 7;
export declare const DEFAULT_MIN_ZOOM_IN_VISIBLE_M = 60;
export declare const DEFAULT_MAX_ZOOM_OUT_VISIBLE_WIDTH_M = 1000;
export declare const DEFAULT_MAX_ZOOM_OUT_VISIBLE_HEIGHT_M = 500;
export declare const DEFAULT_MAX_ZOOM_OUT_METERS_PER_AXIS = 500;
export type ZoomScaleOptions = {
    maxZoomOutMetersPerAxis?: number;
    maxZoomOutVisibleWidthMeters?: number;
    maxZoomOutVisibleHeightMeters?: number;
    minZoomInVisibleMetersPerAxis?: number;
};
export declare function computeZoomScales(viewportW: number, viewportH: number, options?: ZoomScaleOptions): number[];
