export type JunctionPoint = {
    nodeId: string;
    instant: number;
    until?: number;
};
export type JunctionReservation = {
    nodeId: string;
    instant: number;
    until?: number;
    timelineRow: number;
    reserved?: boolean;
};
export declare function junctionClashKey(nodeId: string): string;
export declare function traversalOvertakes(aEnter: number, aExit: number, bEnter: number, bExit: number): boolean;
export declare function junctionOvertakes(bookings: JunctionShiftQuery['bookings'], nodeId: string, enter: number, exit: number, timelineRow: number, daySeconds: number): boolean;
export declare function occupancyGapSeconds(args: {
    berth: boolean;
    bStops: boolean;
    passSeconds: number;
}): number;
export declare function berthGapSeconds(passSeconds: number): number;
export declare function occupancyStops(from: number, until: number | undefined): boolean;
export type JunctionShiftQuery = {
    points: ReadonlyArray<JunctionPoint | null>;
    bookings: ReadonlyMap<string, readonly JunctionReservation[]>;
    timelineRow: number;
    minShift: number;
    maxShift: number;
    bufferSeconds: number;
    daySeconds: number;
    alignSeconds: number;
    berthNodeIds?: ReadonlySet<string>;
    preferBerthClearance?: boolean;
};
export declare function cyclicGapSeconds(a: number, b: number, daySeconds: number): number;
export declare function occupanciesClash(aFrom: number, aUntil: number, bFrom: number, bUntil: number, bufferSeconds: number, daySeconds: number, afterBufferSeconds?: number): boolean;
export declare function hasPreferredBerthClearance(query: JunctionShiftQuery, shift?: number): boolean;
export declare function solveJunctionShift(query: JunctionShiftQuery, extra?: number): number | null;
export type JunctionBlockDiagnosis = {
    minShift: number;
    maxShift: number;
    bufferSeconds: number;
    points: Array<{
        nodeId: string;
        instant: number;
        bookingsInWindow: JunctionReservation[];
    }>;
};
export declare function diagnoseJunctionBlock(query: JunctionShiftQuery): JunctionBlockDiagnosis;
