import type { MapAreaObject } from '../../types/area';
import type { FacilityObject } from '../../types/facility';
import type { TrackNetwork } from './types';
export declare function trackCodeFromFacility(track: FacilityObject): string | null;
export declare function buildTrackNetwork(areas: MapAreaObject[]): TrackNetwork;
export declare const EMPTY_TRACK_NETWORK: TrackNetwork;
export declare function getTrackNetwork(areas: MapAreaObject[]): TrackNetwork;
export declare function invalidateTrackNetworkCache(areas: MapAreaObject[]): void;
