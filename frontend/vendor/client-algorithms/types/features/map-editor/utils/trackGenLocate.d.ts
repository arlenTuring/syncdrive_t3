import { type PathXY } from './trackGenPaths';
export type LocateFacility = {
    id: string;
    parameters?: Record<string, unknown>;
};
type Piece = {
    facilityId: string;
    road: string;
    lane: number;
    s0: number;
    s1: number;
    f0: number;
    f1: number;
    real: PathXY;
    local: PathXY;
    travelRad: number;
    againstPath: boolean;
    bidirectional: boolean;
};
export type TrackJoin = {
    to: string;
    end: 0 | 1;
    toEnd: 0 | 1;
};
export type TrackGenIndex = {
    cellM: number;
    grid: Map<string, number[]>;
    pieces: Piece[];
    joins: Map<string, TrackJoin[]>;
    lengthM: Map<string, number>;
};
export declare const JOIN_TOLERANCE_M = 1.5;
export declare function buildTrackGenIndex(facilities: LocateFacility[]): TrackGenIndex;
export declare function tracksAreConnected(index: TrackGenIndex, a: string, b: string): boolean;
export type BranchIdentity = {
    status: 'confirmed';
    reason: 'geometry' | 'continuity' | 'route' | 'heading';
    rivals: string[];
} | {
    status: 'ambiguous';
    reason: 'geometric_tie';
    rivals: string[];
};
export type Located = {
    facilityId: string;
    branchId: string;
    road: string;
    lane: number;
    sM: number;
    along: number;
    local: {
        x: number;
        y: number;
    };
    offsetM: number;
    distanceM: number;
    scoreMargin: number;
    distanceMarginM: number;
    identity: BranchIdentity;
    offRoute: boolean | null;
    candidates?: LocateCandidateDiag[];
    headingConflict: boolean;
    travelRad: number;
};
export type LocateOptions = {
    headingRad?: number;
    speedMps?: number;
    previousFacilityId?: string;
    corridorFacilityIds?: ReadonlySet<string>;
    routeBranchIds?: ReadonlySet<string>;
    maxDistanceM?: (branchId: string) => number;
    collectCandidates?: boolean;
};
export type LocateCandidateDiag = {
    facilityId: string;
    road: string;
    lane: number;
    along: number;
    distanceM: number;
    offsetM: number;
    eligible: boolean;
    headingGapDeg: number | null;
    headingPenalty: number;
    stickyBonus: number;
    nonAdjacentPenalty: number;
    offRoutePenalty: number;
    gatePenalty: number;
    score: number;
};
export declare const HEADING_PENALTY_M = 6;
export declare const HEADING_RELIABLE_MPS = 0.5;
export declare const CANDIDATE_GATE_M = 1.2;
export declare const OFF_ROUTE_PENALTY_M = 6;
export declare const STICKY_BONUS_M = 0.8;
export declare const NON_ADJACENT_PENALTY_M = 1.5;
export declare const SEAM_HYSTERESIS_M = 0.3;
export declare const GEOMETRY_SEPARATION_M = 0.3;
export declare function locateByField(index: TrackGenIndex, xM: number, yM: number, optionsOrHeading?: LocateOptions | number): Located | null;
export {};
