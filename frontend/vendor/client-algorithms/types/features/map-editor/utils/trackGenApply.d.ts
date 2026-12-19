import type { FacilityObject } from '../types/facility';
import { type TrackGenLayout, type Vec2 } from './trackGenLayout';
import { type TrackGenGroup } from './trackGenGroups';
export type BuiltFacility = {
    id: string;
    type: FacilityObject['type'];
    name: FacilityObject['name'];
    customName: string;
    rotation: number;
    parameters: Record<string, unknown>;
    box: {
        xM: number;
        yM: number;
        wM: number;
        hM: number;
    };
};
export type ApplyResult = {
    facilities: BuiltFacility[];
    extentM: {
        wM: number;
        hM: number;
    };
};
export declare const LANE_HALF_W_M = 1.675;
export declare function realBounds(path: Vec2[]): {
    refFieldXMinM?: undefined;
    refFieldXMaxM?: undefined;
    refFieldYMinM?: undefined;
    refFieldYMaxM?: undefined;
} | {
    refFieldXMinM: number;
    refFieldXMaxM: number;
    refFieldYMinM: number;
    refFieldYMaxM: number;
};
export declare function buildFacilitiesFromLayout(layout: TrackGenLayout, nextId: () => string, groups?: TrackGenGroup[]): ApplyResult;
