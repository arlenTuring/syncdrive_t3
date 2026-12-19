import type { OpenDriveBounds } from '../opendrive';
export declare const BASEMAP_GRID_DIVISIONS = 50;
export type BasemapWorldBounds = OpenDriveBounds;
export declare function isBasemapWorldBounds(v: unknown): v is BasemapWorldBounds;
export declare function buildBasemapGridAxis(min: number, max: number, divisions?: number): number[];
export declare function basemapSpanM(bounds: BasemapWorldBounds): {
    w: number;
    h: number;
};
export declare function worldToBasemapPx(x: number, y: number, bounds: BasemapWorldBounds, widthPx: number, heightPx: number): {
    x: number;
    y: number;
};
export declare function formatBasemapGridLabel(value: number, cellSize: number): string;
