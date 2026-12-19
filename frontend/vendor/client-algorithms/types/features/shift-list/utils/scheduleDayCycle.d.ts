export declare const SCHEDULE_DAY_MINUTES: number;
export type DayCycleSegment = {
    startMinute: number;
    endMinute: number;
};
export declare function wrapScheduleMinute(minute: number): number;
export declare function formatScheduleClockHms(minute: number): string;
export declare function formatScheduleClockHm(minute: number): string;
export declare function formatScheduleClockRangeHms(startMinute: number, endMinute: number): string;
export declare function splitIntoDayCycleSegments(startMinute: number, endMinute: number): DayCycleSegment[];
export declare function resolveDayCopySegments(startMinute: number, endMinute: number, copyIndex: number, copyCount: number): DayCycleSegment[];
export declare function continuousDayCopiesNear(startMinute: number, endMinute: number, nearMinute: number): DayCycleSegment[];
export declare function continuousIntervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean;
export declare function earliestStartPastBlockerOnDayCycle(occupantStartMinute: number, occupantEndMinute: number, blockerStartMinute: number, blockerEndMinute: number): number | null;
export declare function blocksConflictOnDayCycle(aStartMinute: number, aEndMinute: number, bStartMinute: number, bEndMinute: number): boolean;
