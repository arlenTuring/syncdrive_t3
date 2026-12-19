import type { MapAreaDomain, MapAreaLayout } from '../types/area';
import type { FacilityName, FacilityObject, RotationDeg } from '../types/facility';
import type { FacilityType } from '../types/facility';
export type FacilityFrameStrokeSnapshot = {
    enabled: boolean;
    widthPx: number;
    color: string;
    style: 'solid' | 'dashed' | 'dotted';
};
export type FacilityFormatSnapshot = {
    facilityType: FacilityType;
    facilityName: FacilityName;
    rotation: RotationDeg;
    canvasSizePx: {
        w: number;
        h: number;
    };
    layoutSizeM: {
        w: number;
        h: number;
    };
    parameters: Record<string, unknown>;
    frameStroke?: FacilityFrameStrokeSnapshot;
};
type DomainSpan = {
    w: number;
    h: number;
};
export declare function canApplyFacilityFormat(snapshot: FacilityFormatSnapshot, target: FacilityObject): boolean;
export declare function extractFacilityFormat(facility: FacilityObject, domain: MapAreaDomain, layout: MapAreaLayout, domainSpan?: DomainSpan): FacilityFormatSnapshot;
export declare function applyFacilityFormat(target: FacilityObject, snapshot: FacilityFormatSnapshot, _domain: MapAreaDomain, _layout: MapAreaLayout, _domainSpan?: DomainSpan): FacilityObject;
export {};
