import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export type SnapRect = {
    left: number;
    top: number;
    width: number;
    height: number;
};
export type AlignGuideLine = {
    axis: 'x' | 'y';
    at: number;
    from: number;
    to: number;
};
export declare const FACILITY_ALIGN_SNAP_PX = 5;
export declare function resolveFacilityAlignSnapThresholdPx(mapScale?: number): number;
export declare function snapDragRectWithAlignGuides(moving: SnapRect, peers: SnapRect[], areaBounds: SnapRect, thresholdPx?: number): {
    rect: SnapRect;
    guides: AlignGuideLine[];
};
export declare function facilitySnapRectInAreaLocal(fac: FacilityObject, area: MapAreaObject): SnapRect;
export declare function facilitySnapRectOnMapCanvas(fac: FacilityObject, area: MapAreaObject): SnapRect;
export declare function snapRectFromMapCanvasToAreaLocal(rect: SnapRect, area: MapAreaObject): SnapRect;
export declare function buildCrossAreaPeerSnapRects(allAreas: MapAreaObject[], hostAreaId: string): SnapRect[];
export type ResizeDirection = 'top' | 'right' | 'bottom' | 'left' | 'topRight' | 'bottomRight' | 'bottomLeft' | 'topLeft';
export declare function snapResizeRectWithAlignGuides(moving: SnapRect, direction: ResizeDirection, peers: SnapRect[], areaBounds: SnapRect, thresholdPx?: number, minSize?: {
    width: number;
    height: number;
}): {
    rect: SnapRect;
    guides: AlignGuideLine[];
};
