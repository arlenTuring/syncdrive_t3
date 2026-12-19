export declare const WORLD_UNITS_PER_METER = 10;
export declare const SNAP_METERS = 0.1;
export declare const AUX_LINE_SPACING_METERS = 5;
export { DEFAULT_MAP_EXTENT_WIDTH_METERS as MAP_EXTENT_WIDTH_METERS, DEFAULT_MAP_EXTENT_HEIGHT_METERS as MAP_EXTENT_HEIGHT_METERS, } from './mapExtent';
export declare const VIEW_BASELINE_WIDTH_M = 1000;
export declare const VIEW_BASELINE_HEIGHT_M = 500;
export declare const MAP_ZOOM_FACTOR_MIN = 0.1;
export declare const MAP_ZOOM_FACTOR_MAX = 2.5;
export declare const MAP_EDITOR_VIEWPORT_PAN_GUTTER_PX = 280;
export declare function clampMapZoomFactor(n: number): number;
export declare function viewportScalesFromZoomFactors(viewportW: number, viewportH: number, zoomFactorX: number, zoomFactorY: number): {
    sx: number;
    sy: number;
};
export declare function viewportScalesFromUniformZoomFactor(viewportW: number, viewportH: number, zoomFactor: number): {
    sx: number;
    sy: number;
};
export declare function worldPxToMeters(n: number): number;
export declare function metersToWorldPx(m: number): number;
