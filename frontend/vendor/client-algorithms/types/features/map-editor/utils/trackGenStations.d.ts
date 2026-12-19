import type { MapAreaObject } from '../types/area';
import { type TrackGenIndex } from './trackGenLocate';
export type StationFix = {
    facilityId: string;
    stationId: string;
    stationName: string;
    roadId: string;
    laneId: number;
    sM: number;
    offsetM: number;
};
export type StationMileageIndex = {
    stations: StationFix[];
    byLane: Map<string, StationFix[]>;
};
export declare function buildStationMileageIndex(areas: MapAreaObject[], index: TrackGenIndex | null): StationMileageIndex;
export type StationProgress = {
    from: StationFix | null;
    next: StationFix | null;
    distanceToNextM: number | null;
    distanceFromM: number | null;
};
export declare function stationProgressAt(index: StationMileageIndex, fix: {
    roadId: string;
    laneId: number;
    sM: number;
}): StationProgress;
