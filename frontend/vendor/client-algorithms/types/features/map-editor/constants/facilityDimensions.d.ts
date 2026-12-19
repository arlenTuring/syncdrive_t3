import type { FacilityName, FacilityObject, FacilityType } from '../types/facility';
import type { MapAreaDomain, MapAreaLayout } from '../types/area';
export declare const MIN_FACILITY_CANVAS_PX = 1;
export declare const MIN_FACILITY_SIZE_M = 0.1;
export declare const TRACK_RAIL_WIDTH_M = 3.5;
export declare const POLE_DEFAULT_SIZE_M: {
    readonly w: 3;
    readonly h: 10.5;
};
export declare const POLE_ASSET_CONTENT: {
    readonly left: 0.33;
    readonly top: 0.05;
    readonly width: 0.34;
    readonly height: 0.58;
};
export type PoleVisualLayout = {
    frameW: number;
    frameH: number;
    iconSide: number;
    imgLeft: number;
    imgTop: number;
};
export declare function poleIconFillBoxStyle(boxW: number, boxH: number): {
    width: number;
    height: number;
    left: number;
    top: number;
};
export declare function resolvePoleVisualLayout(areaW: number, areaH: number): PoleVisualLayout;
export declare function resolvePoleFrameSizePx(areaW: number, areaH: number): {
    w: number;
    h: number;
};
export declare const TRACK_VARIANT_SIZE_M: {
    RailCorner: {
        w: number;
        h: number;
    };
    RailTaper: {
        w: number;
        h: number;
    };
    RailSwitch: {
        w: number;
        h: number;
    };
    RailCross: {
        w: number;
        h: number;
    };
};
export declare const AREA_DROP_DEFAULTS: {
    readonly maxSpanFrac: number;
    readonly minSidePx: 16;
    readonly signal: {
        readonly shortFrac: 0.08;
        readonly minPx: 28;
        readonly maxPx: 72;
    };
    readonly pole: {
        readonly shortFrac: 0.08;
        readonly hMinPx: 22;
        readonly hMaxPx: 60;
        readonly wMinPx: 10;
        readonly wMaxPx: 30;
    };
    readonly facility: {
        readonly wShortFrac: 0.12;
        readonly hShortFrac: number;
        readonly wMinPx: 42;
        readonly wMaxPx: 150;
        readonly hMinPx: 32;
        readonly hMaxPx: 115;
    };
    readonly docking: {
        readonly shortFrac: 0.04875;
        readonly minPx: 18;
        readonly maxPx: 42;
    };
    readonly waypoint: {
        readonly shortFrac: 0.0275;
        readonly minPx: 10;
        readonly maxPx: 20;
    };
    readonly psd: {
        readonly longFrac: 0.04125;
        readonly shortFrac: 0.015;
        readonly wMinPx: 24;
        readonly wMaxPx: 90;
        readonly hMinPx: 10;
        readonly hMaxPx: 18;
    };
    readonly slot: {
        readonly longFrac: 0.18;
        readonly shortFrac: 0.055;
        readonly wMinPx: 72;
        readonly wMaxPx: 280;
        readonly hMinPx: 22;
        readonly hMaxPx: 56;
    };
    readonly roadLine: {
        readonly longFrac: 0.28;
        readonly shortFrac: 0.016;
        readonly wMinPx: 100;
        readonly wMaxPx: 420;
        readonly hMinPx: 8;
        readonly hMaxPx: 22;
    };
    readonly trackBandDivisor: 14;
    readonly rail: {
        readonly lengthSpanFrac: 0.046875;
        readonly bandScale: 0.375;
    };
    readonly railSwitchScale: 0.8;
    readonly taperRampRun: 3;
};
export declare function defaultAreaSizePxForDrop(type: FacilityType, name: FacilityName | undefined, domain: MapAreaDomain, layout: MapAreaLayout): {
    w: number;
    h: number;
};
export declare function defaultMapChromeSizePxForDrop(kind: 'area' | 'basemap' | 'trackGen', mapPixelSize: {
    width: number;
    height: number;
}): {
    w: number;
    h: number;
};
export declare function defaultCanvasSizePxForType(type: FacilityType, name?: FacilityName): {
    w: number;
    h: number;
};
export declare function defaultSizeMetersForType(type: FacilityType, name?: FacilityName): {
    w: number;
    h: number;
};
export declare function clampSizeMeters(m: {
    w: number;
    h: number;
}, maxMeters?: {
    w: number;
    h: number;
}): {
    w: number;
    h: number;
};
export declare function getFacilitySizeMeters(f: FacilityObject, maxMeters?: {
    w: number;
    h: number;
}): {
    w: number;
    h: number;
};
export declare function facilityNodeWorldSize(f: FacilityObject): {
    w: number;
    h: number;
};
export declare function defaultPlacementNodeWorldSize(): {
    w: number;
    h: number;
};
export declare const MAX_NODE_WORLD_W: number;
export declare const MAX_NODE_WORLD_H: number;
