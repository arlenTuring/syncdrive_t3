import { evalGeometryAt } from './geometry';
import type { OpenDriveBounds, OpenDrivePoint } from './types';
export type LaneCenterline = {
    key: string;
    roadId: string;
    laneId: number;
    laneType: string;
    mmslLaneId: string | null;
    inJunction: boolean;
    points: OpenDrivePoint[];
    stations: number[];
    lengthM: number;
    widthM: number;
};
export type RoadLink = {
    type: string;
    id: string;
    contact: 'start' | 'end' | null;
};
export type RoadInfo = {
    id: string;
    name: string;
    lengthM: number;
    junctionId: string;
    predecessor: RoadLink | null;
    successor: RoadLink | null;
    refPoints: OpenDrivePoint[];
    innerGapM: number[];
    headingFromDeg: number;
    headingToDeg: number;
    lanes: Array<{
        id: number;
        type: string;
        widthM: number;
        mmslLaneId: string | null;
    }>;
};
export type LaneCenterlinePlan = {
    lanes: LaneCenterline[];
    roads: RoadInfo[];
    bounds: OpenDriveBounds;
    roadCount: number;
    laneCount: number;
};
export type ParseLaneCenterlinesOptions = {
    sampleStepM?: number;
    laneTypes?: string[];
};
export declare function parseLaneCenterlines(xml: string, options?: ParseLaneCenterlinesOptions): LaneCenterlinePlan;
export { evalGeometryAt };
