import type { MapPixelSize } from '../types/area';
export type { MapPixelSize };
export declare const MIN_MAP_PIXEL = 320;
export declare const MAX_MAP_PIXEL = 8192;
export declare const DEFAULT_MAP_PIXEL_WIDTH = 1920;
export declare const DEFAULT_MAP_PIXEL_HEIGHT = 1080;
export declare const DEFAULT_MAP_PIXEL_SIZE: MapPixelSize;
export declare function clampMapPixelSize(raw: Partial<MapPixelSize>): MapPixelSize;
