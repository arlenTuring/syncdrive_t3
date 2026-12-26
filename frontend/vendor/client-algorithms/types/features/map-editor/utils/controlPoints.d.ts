import type { MapAreaObject } from '../types/area';
import type { MapPlannedRoute } from '../types/mapFile';
import type { ControlPointLeg, ControlPoints, PointTopology } from '../types/pointTopology';
export declare function controlPointSignature(areas: MapAreaObject[], routes: readonly MapPlannedRoute[], topology: PointTopology): string;
export type ControlPointProgress = {
    done: number;
    total: number;
    leg: number;
    other: number;
    related: boolean;
    legs: ControlPointLeg[];
};
export declare function planControlPoints(areas: MapAreaObject[], routes: readonly MapPlannedRoute[], topology: PointTopology): Generator<ControlPointProgress, ControlPoints>;
