import type { VehiclePlacementAcrossAreas } from '../resolveVehicleTrackPlacement';
import type { TrackNetwork, TrackNetworkSegment } from './types';
import { type LocateOptions } from '../../utils/trackGenLocate';
export type TrackLocateOptions = LocateOptions & {
    previousTrackId?: string;
};
export declare function findRefFieldSegmentsAtPoint(network: Pick<TrackNetwork, 'segments'>, xM: number, yM: number): TrackNetworkSegment[];
export declare function pickRefFieldSegment(matches: TrackNetworkSegment[], point?: {
    xM: number;
    yM: number;
}): TrackNetworkSegment | null;
export declare const LOCATE_TOLERANCE_M = 0.5;
export declare function trackAcceptDistanceM(track: {
    parameters?: Record<string, unknown>;
} | undefined): number;
export declare function locateOnTrackNetwork(network: TrackNetwork, xM: number, yM: number, options?: number | TrackLocateOptions): VehiclePlacementAcrossAreas | null;
export declare function trackCodeAtFieldPoint(network: TrackNetwork, xM: number, yM: number): string | null;
