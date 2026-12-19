import type { FacilityObject } from '../types/facility';
import { getValidRefFieldBounds, type RefFieldBoundsMeters } from './facilityRefFieldBounds';
export declare const FACILITY_DOCKING_POINT_KEY = "facilityDockingPoint";
export type FacilityDockingPoint = {
    xM: number;
    yM: number;
    alias?: string;
};
export declare function parseFacilityDockingPoint(parameters: Record<string, unknown> | undefined): FacilityDockingPoint | null;
export declare function clampPointToRefFieldBounds(point: FacilityDockingPoint, bounds: {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
}): FacilityDockingPoint;
export declare function defaultFacilityDockingPoint(bounds: {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
}): FacilityDockingPoint;
export declare function defaultFacilityDockingPointAtCenter(bounds: {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
}): FacilityDockingPoint;
export declare function getFacilityDockingPoint(facility: Pick<FacilityObject, 'type' | 'parameters'>): FacilityDockingPoint | null;
export declare function serializeFacilityDockingPoint(point: FacilityDockingPoint): {
    xM: number;
    yM: number;
    alias?: string;
};
export declare function patchFacilityDockingPoint(parameters: Record<string, unknown> | undefined, point: FacilityDockingPoint | null): Record<string, unknown>;
export declare function facilityDockingPointToAlong(point: FacilityDockingPoint, bounds: {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
}): {
    alongX: number;
    alongY: number;
};
export declare function alongToFacilityDockingPoint(alongX: number, alongY: number, bounds: {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
}): FacilityDockingPoint;
export declare function resolveFacilityDockingPointBaseName(facility: FacilityObject): string;
export declare function resolveFacilityDockingPointDefaultAlias(facility: FacilityObject): string;
export declare function resolveFacilityDockingPointAlias(facility: FacilityObject): string;
export declare function resolveFacilityDockingPointListTitle(facility: FacilityObject): string;
export declare function resolveFacilityDockingPointTopologyLabel(facility: FacilityObject): string;
export declare function describeFacilityDockingPointBounds(bounds: RefFieldBoundsMeters | ReturnType<typeof getValidRefFieldBounds>): string;
