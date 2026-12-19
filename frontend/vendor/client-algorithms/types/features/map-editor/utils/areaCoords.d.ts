import type { MapAreaDomain, MapAreaLayout, MapAreaObject, MapAreaView } from '../types/area';
import type { FacilityObject } from '../types/facility';
export declare function domainWidthM(domain: MapAreaDomain): number;
export declare function domainHeightM(domain: MapAreaDomain): number;
export declare function normalizeAreaView(view?: Partial<MapAreaView>): MapAreaView;
export type MapAreaPatch = Partial<Omit<MapAreaObject, 'view'>> & {
    view?: Partial<MapAreaView>;
};
export declare function areaPxPerMeter(layout: MapAreaLayout, domain: MapAreaDomain): {
    pxPerMeterX: number;
    pxPerMeterY: number;
};
export declare function contentPxPerMeterFromLayout(layout: MapAreaLayout, domain: MapAreaDomain): {
    pxPerMeterX: number;
    pxPerMeterY: number;
};
export declare function areaContentPxPerMeter(_view: MapAreaView | undefined, layout: MapAreaLayout, domain: MapAreaDomain): {
    pxPerMeterX: number;
    pxPerMeterY: number;
};
export declare function ensureAreaContentScale(area: MapAreaObject): MapAreaObject;
export declare function meterToAreaLocalPx(xM: number, yM: number, domain: MapAreaDomain, layout: MapAreaLayout, _view?: MapAreaView): {
    x: number;
    y: number;
};
export declare function meterSizeToAreaLocalPx(wM: number, hM: number, domain: MapAreaDomain, layout: MapAreaLayout): {
    w: number;
    h: number;
};
export declare function areaLocalPxSizeToMeters(wPx: number, hPx: number, domain: MapAreaDomain, layout: MapAreaLayout): {
    w: number;
    h: number;
};
export declare function areaLocalPxToMeter(xPx: number, yPx: number, domain: MapAreaDomain, layout: MapAreaLayout, _view?: MapAreaView): {
    x: number;
    y: number;
};
export declare function areaPositionToCssTopLeft(areaPosition: {
    x: number;
    y: number;
}, areaSize: {
    w: number;
    h: number;
}, layoutHPx: number): {
    left: number;
    top: number;
};
export declare function cssTopLeftToAreaPosition(css: {
    left: number;
    top: number;
}, areaSize: {
    w: number;
    h: number;
}, layoutHPx: number): {
    x: number;
    y: number;
};
export declare function cssLocalToAreaPosition(cssLocal: {
    x: number;
    y: number;
}, areaSize: {
    w: number;
    h: number;
}, layoutHPx: number): {
    x: number;
    y: number;
};
export declare function areaContentOffsetPx(_view?: MapAreaView): {
    x: number;
    y: number;
};
export declare function layoutResizeViewPatch(_startLayout: MapAreaLayout, _startContentOffset: {
    x: number;
    y: number;
}, _newLayout: MapAreaLayout): Partial<MapAreaView>;
export declare function layoutChangeContentOffsetPatch(_oldLayout: MapAreaLayout, _view: MapAreaView, _newLayout: MapAreaLayout): Partial<MapAreaView> | null;
export declare function normalizeAreaDomain(domain: MapAreaDomain): MapAreaDomain;
export declare function clientToAreaLocalPx(clientX: number, clientY: number, areaInnerEl: HTMLElement, mapScale?: number): {
    x: number;
    y: number;
};
export declare function facilityMeterFromAreaPointer(clientX: number, clientY: number, areaInnerEl: HTMLElement, mapScale: number, domain: MapAreaDomain, layout: MapAreaLayout): {
    x: number;
    y: number;
};
export declare function clampFacilityMeterPosition(xM: number, yM: number, _sizeM?: {
    w: number;
    h: number;
}, _domain?: MapAreaDomain): {
    x: number;
    y: number;
};
export declare function clampFacilityPositionInAreaDomain(facility: FacilityObject, _domain: MapAreaDomain): FacilityObject;
export declare function clampFacilityToAreaDomain(facility: FacilityObject, _domain: MapAreaDomain): FacilityObject;
export declare function clampFacilitiesToAreaDomain(facilities: FacilityObject[], _domain: MapAreaDomain): FacilityObject[];
export declare function clampFacilityPositionsToAreaDomain(facilities: FacilityObject[], _domain: MapAreaDomain): FacilityObject[];
export declare function zoomAreaViewAtAnchor(view: MapAreaView, _nextZoom: number, _anchorLocalPx: {
    x: number;
    y: number;
} | undefined, _layout: MapAreaLayout, _domain: MapAreaDomain): MapAreaView;
export declare function isMeterInDomain(xM: number, yM: number, domain: MapAreaDomain): boolean;
export declare function clampMeterPointToDomain(point: {
    x: number;
    y: number;
}, _domain: MapAreaDomain): {
    x: number;
    y: number;
};
