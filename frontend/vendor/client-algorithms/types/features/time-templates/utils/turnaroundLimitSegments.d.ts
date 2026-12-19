import { type ScheduleTask, type TimeSlotAttribute, type TimeSlotInterval } from '../types/editor';
export type TurnaroundLimitSegment = {
    startMinute: number;
    endMinute: number;
    activePassengerCount: number;
    headwaySeconds: number | null;
    turnaroundLimitSeconds: number | null;
};
export declare function computeTurnaroundLimitSegments(tasks: ScheduleTask[], intervals: TimeSlotInterval[], attributes: TimeSlotAttribute[]): TurnaroundLimitSegment[];
export declare function formatTurnaroundLimitLabel(seconds: number | null, vehicleCount?: number | null): string;
export declare function resolveStrictestTurnaroundLimitSeconds(tasks: ScheduleTask[], intervals: TimeSlotInterval[], attributes: TimeSlotAttribute[]): number | null;
