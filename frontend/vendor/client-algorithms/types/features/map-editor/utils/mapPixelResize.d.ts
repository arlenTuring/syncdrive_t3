import { type MapPixelSize } from '../constants/mapPixel';
import type { MapAreaObject } from '../types/area';
export type MapPixelResizeEdge = 'left' | 'right' | 'top' | 'bottom' | 'tl' | 'tr' | 'bl' | 'br';
export declare const MAP_PIXEL_FRAME_TRACK_PX = 14;
export declare function cursorForMapPixelEdge(edge: MapPixelResizeEdge): string;
export declare function minMapPixelSizeFromAreas(areas: MapAreaObject[], paddingPx?: number): MapPixelSize;
export type MapPixelResizeResult = {
    pixelSize: MapPixelSize;
    areaOffsetPx: {
        dx: number;
        dy: number;
    };
};
export declare function mapPixelSizeFromEdgeDrag(start: MapPixelSize, edge: MapPixelResizeEdge, dx: number, dy: number, minSize: MapPixelSize): MapPixelResizeResult;
