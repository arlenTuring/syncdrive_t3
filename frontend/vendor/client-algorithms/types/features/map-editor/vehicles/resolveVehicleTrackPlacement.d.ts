import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
import { buildTrackNetwork, getTrackNetwork } from './trackNetwork/scanMap';
import type { TrackNetwork } from './trackNetwork/types';
import type { PathXY } from '../utils/trackGenPaths';
import type { TrackGenLatMode } from '../utils/trackGenPaths';
export type VehicleNetworkFix = {
    roadId: string;
    laneId: number;
    sM: number;
    offsetM: number;
    alongFrac: number;
    distanceM?: number;
    branchId?: string;
    identity?: import('../utils/trackGenLocate').BranchIdentity;
    distanceMarginM?: number;
    scoreMargin?: number;
    offRoute?: boolean | null;
    headingConflict?: boolean;
    travelRad?: number;
};
export type VehicleTrackPlacement = {
    areaLocalX: number;
    areaLocalY: number;
    trackId: string;
    score: number;
    network?: VehicleNetworkFix;
    source?: 'generated' | 'manual' | 'zone' | 'area' | 'yard';
};
export type VehiclePlacementAcrossAreas = {
    area: MapAreaObject;
    placement: VehicleTrackPlacement;
};
export declare function isYardVehiclePayload(payload: Record<string, unknown> | undefined): boolean;
export declare function parseYardSlotIdFromPayload(payload: Record<string, unknown> | undefined): string | null;
export declare function resolveYardFacilityPlacement(areas: MapAreaObject[], payload: Record<string, unknown> | undefined): VehiclePlacementAcrossAreas | null;
export declare function findTrackBySegmentLabel(area: MapAreaObject, segmentLabel: string | undefined): FacilityObject | null;
export declare function fieldPositionToFacilityAreaLocal(xM: number, yM: number, facility: FacilityObject, area: MapAreaObject, options?: {
    extrapolate?: boolean;
}): {
    x: number;
    y: number;
} | null;
export declare function trackLocalPathPointToAreaLocal(track: FacilityObject, area: MapAreaObject, uv: {
    x: number;
    y: number;
}): {
    x: number;
    y: number;
};
export declare function offsetLocalPoint(local: PathXY, along: number, sideM: number, latPerBox: [number, number] | null, mode: TrackGenLatMode): {
    x: number;
    y: number;
};
export type HeadingReference = {
    track: FacilityObject;
    along: number;
};
export declare function drawnDirectionAtField(track: FacilityObject, area: MapAreaObject, xM: number, yM: number, headingRad?: number, alongHint?: number, reference?: HeadingReference): {
    x: number;
    y: number;
} | null;
export declare function drawnRotateWithSwingDeg(track: FacilityObject, area: MapAreaObject, xM: number, yM: number, headingRad?: number | null, alongHint?: number, reference?: HeadingReference): number | null;
export declare function rotateDegForDrawnDirection(dir: {
    x: number;
    y: number;
}): number;
export declare function trackAreaLocalAt(track: FacilityObject, area: MapAreaObject, along: number, sideM: number): {
    x: number;
    y: number;
} | null;
export declare function fieldPositionToTrackAreaLocal(xM: number, yM: number, track: FacilityObject, area: MapAreaObject, options?: {
    extrapolate?: boolean;
}): {
    x: number;
    y: number;
} | null;
export declare function resolveVehicleTrackPlacementInArea(xM: number, yM: number, area: MapAreaObject): VehicleTrackPlacement | null;
export declare function previousTrackIdOf(last: VehiclePlacementAcrossAreas | null | undefined, wasYard: boolean): string | undefined;
export declare function resolveVehiclePlacementAcrossAreas(areas: MapAreaObject[], xM: number, yM: number, network?: TrackNetwork, options?: {
    preferYardPlacement?: boolean;
    payload?: Record<string, unknown>;
    headingRad?: number;
    speedMps?: number;
    previousTrackId?: string;
    corridorFacilityIds?: ReadonlySet<string>;
    routeBranchIds?: ReadonlySet<string>;
    yardSlotId?: string | null;
}): VehiclePlacementAcrossAreas | null;
export declare function resolveTrackCodeForDisplay(areas: MapAreaObject[], xM: number, yM: number, network?: TrackNetwork): string | null;
export { buildTrackNetwork, getTrackNetwork, type TrackNetwork };
export { findRefFieldOverlaps } from './trackNetwork/validate';
