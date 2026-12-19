import type { MapAreaDomain, MapAreaLayout } from '../types/area';
import type { FacilityObject } from '../types/facility';
export type AreaLayoutAnchor = {
    wPx: number;
    hPx: number;
};
export type AreaPosition = {
    x: number;
    y: number;
};
export type AreaPositionPx = AreaPosition;
export type AreaSize = {
    w: number;
    h: number;
};
export type AreaSizePx = AreaSize;
export type FieldPositionM = {
    x: number;
    y: number;
};
export declare function resolveFacilityAreaLayoutAnchor(f: FacilityObject, layout: MapAreaLayout): AreaLayoutAnchor;
export declare function resolveFacilityAreaPosition(f: FacilityObject, domain: MapAreaDomain, layout: MapAreaLayout): AreaPositionPx;
export declare function resolveFacilityAreaSize(f: FacilityObject, domain: MapAreaDomain, layout: MapAreaLayout, domainSpan?: {
    w: number;
    h: number;
}): AreaSizePx;
export declare function resolveFacilityRotationDeg(f: FacilityObject): number;
export declare function clampAreaPositionInLayout(areaPosition: AreaPositionPx, areaSize: AreaSizePx, layout: MapAreaLayout, rotationDeg?: number): AreaPositionPx;
export declare function clampCssTopLeftInLayout(css: {
    left: number;
    top: number;
}, areaSize: AreaSizePx, layout: MapAreaLayout, rotationDeg?: number): {
    left: number;
    top: number;
};
export declare function resolveFacilitySnapRectCss(f: FacilityObject, domain: MapAreaDomain, layout: MapAreaLayout, domainSpan?: {
    w: number;
    h: number;
}): {
    left: number;
    top: number;
    width: number;
    height: number;
};
export declare function resolveFacilityRenderPlacement(f: FacilityObject, domain: MapAreaDomain, layout: MapAreaLayout, domainSpan?: {
    w: number;
    h: number;
}): {
    css: {
        left: number;
        top: number;
    };
    areaSize: AreaSizePx;
};
export declare function areaLayoutResizeMapFreezeOffset(startLayout: MapAreaLayout, liveLayout: MapAreaLayout): {
    left: number;
    top: number;
};
export declare function resolveFacilityRenderPlacementDuringAreaResize(f: FacilityObject, domain: MapAreaDomain, startLayout: MapAreaLayout, liveLayout: MapAreaLayout, domainSpan?: {
    w: number;
    h: number;
}): {
    css: {
        left: number;
        top: number;
    };
    areaSize: AreaSizePx;
};
export declare function resolveFacilityCssTopLeft(f: FacilityObject, domain: MapAreaDomain, layout: MapAreaLayout, domainSpan?: {
    w: number;
    h: number;
}): {
    left: number;
    top: number;
};
export declare function fieldPositionFromArea(areaPosition: AreaPositionPx, domain: MapAreaDomain, layout: MapAreaLayout): FieldPositionM;
export declare function fieldSizeFromArea(areaSizePx: AreaSizePx, domain: MapAreaDomain, layout: MapAreaLayout): {
    w: number;
    h: number;
};
export declare function ensureFacilityDualCoords(f: FacilityObject, domain: MapAreaDomain, layout: MapAreaLayout): FacilityObject;
export declare const FACILITY_AREA_NUDGE_STEP_PX = 0.5;
export declare function nudgeFacilityInArea(f: FacilityObject, deltaAreaPx: {
    x: number;
    y: number;
}, domain: MapAreaDomain, layout: MapAreaLayout): FacilityObject;
export declare function facilityWithAreaPosition(f: FacilityObject, areaPosition: AreaPositionPx, domain: MapAreaDomain, layout: MapAreaLayout, domainSpan?: {
    w: number;
    h: number;
}): FacilityObject;
export declare function facilityWithAreaSize(f: FacilityObject, areaSizePx: AreaSizePx): FacilityObject;
export declare function syncAreaFacilitiesFieldCoords(facilities: FacilityObject[], domain: MapAreaDomain, layout: MapAreaLayout): FacilityObject[];
export declare function isAreaLayoutPureMove(oldLayout: MapAreaLayout, newLayout: MapAreaLayout): boolean;
export declare function syncFacilityAreaCoordsAfterLayoutResize(f: FacilityObject, domain: MapAreaDomain, oldLayout: MapAreaLayout, newLayout: MapAreaLayout): FacilityObject;
export declare function syncAreaFacilitiesAreaCoordsAfterLayoutResize(facilities: FacilityObject[], domain: MapAreaDomain, oldLayout: MapAreaLayout, newLayout: MapAreaLayout): FacilityObject[];
export declare function clampAreaFacilitiesInLayout(facilities: FacilityObject[], domain: MapAreaDomain, layout: MapAreaLayout): FacilityObject[];
export declare function syncFacilityFieldCoordsOnly(f: FacilityObject, domain: MapAreaDomain, layout: MapAreaLayout): FacilityObject;
export declare function layoutDisplaySizeMeters(f: FacilityObject, domain: MapAreaDomain, layout: MapAreaLayout, domainSpan?: {
    w: number;
    h: number;
}): {
    w: number;
    h: number;
};
export declare function facilityWithCssTopLeft(f: FacilityObject, cssTopLeft: {
    left: number;
    top: number;
}, domain: MapAreaDomain, layout: MapAreaLayout, domainSpan?: {
    w: number;
    h: number;
}): FacilityObject;
