import type { MapPixelOrigin, MapPixelSize } from '../types/area';
export declare const CROP_WORKSPACE_PADDING_PX = 400;
export type MapCropRect = {
    x: number;
    y: number;
    width: number;
    height: number;
};
export type MapCropWorkspace = {
    workspace: MapPixelSize;
    mapOffset: {
        x: number;
        y: number;
    };
    contentExtent: MapPixelSize;
    cropRect: MapCropRect;
};
export declare function mapContentExtent(viewport: MapPixelSize, pixelOrigin: MapPixelOrigin): MapPixelSize;
export type MapCropResizeEdge = 'left' | 'right' | 'top' | 'bottom' | 'tl' | 'tr' | 'bl' | 'br';
export declare function cursorForCropEdge(edge: MapCropResizeEdge): string;
export declare function createCropWorkspace(viewport: MapPixelSize, pixelOrigin: MapPixelOrigin): MapCropWorkspace;
export declare function clampCropRect(rect: MapCropRect, workspace: MapPixelSize): MapCropRect;
export declare function cropRectFromDrag(start: MapCropRect, edge: MapCropResizeEdge, dx: number, dy: number, workspace: MapPixelSize): MapCropRect;
export type MapCropApplyResult = {
    pixelSize: MapPixelSize;
    pixelOrigin: MapPixelOrigin;
};
export declare function applyMapCrop(crop: MapCropRect, mapOffset: {
    x: number;
    y: number;
}): MapCropApplyResult;
