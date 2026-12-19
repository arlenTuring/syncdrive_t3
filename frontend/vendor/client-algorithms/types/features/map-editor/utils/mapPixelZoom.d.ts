export declare const MAP_PIXEL_ZOOM_LEVEL_COUNT = 7;
export declare const MAP_PIXEL_ZOOM_DEFAULT_LEVEL = 6;
export declare const MAP_PIXEL_ZOOM_WHEEL_SENSITIVITY = 0.0048;
export declare function computeMapPixelZoomMultipliers(viewportW: number, viewportH: number, mapW: number, mapH: number): number[];
export declare function clampMapPixelZoomLevel(level: number): number;
export declare function applyWheelToMapPixelZoomLevel(level: number, deltaY: number): number;
export declare function interpolateMapPixelZoomMultiplier(multipliers: readonly number[], level: number): number;
export declare function stepMapPixelZoomLevel(level: number, deltaY: number): number;
