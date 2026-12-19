import { type ScheduleTask, type TimeSlotAttribute, type TimeSlotInterval } from '../../../time-templates/types/editor';
import type { ShiftScheduleSelectedRoute } from '../../types/create';
export declare const TIMETABLE_GENERATION_ALGORITHM: "periodic-cycle-headway-v2";
export type TimetableGenerationAlgorithm = typeof TIMETABLE_GENERATION_ALGORITHM;
export type HeadwayDeparture = {
    startSecond: number;
    headwaySeconds: number;
    intervalId: string;
    intervalName: string;
};
export type DirectionalHeadwayDeparture = HeadwayDeparture & {
    routeId: string;
    routeIndex: number;
    requiredGapFromPreviousSeconds: number;
};
export declare function generateDeparturesFromHeadway(args: {
    intervals: TimeSlotInterval[];
    attributes: TimeSlotAttribute[];
}): HeadwayDeparture[];
export declare function generateDirectionalDeparturesFromHeadway(args: {
    intervals: TimeSlotInterval[];
    attributes: TimeSlotAttribute[];
    passengerRoutes: ShiftScheduleSelectedRoute[];
    emptyIntervalMainlineSlackSeconds?: number;
}): DirectionalHeadwayDeparture[];
export declare function assignDeparturesToEarliestTimeline(args: {
    departures: HeadwayDeparture[];
    scheduleRowCount: number;
    estimatedOccupancySeconds: number;
    intervalEndSecondByDepartureStart: Map<number, number>;
    interTripGapSeconds?: number;
}): ScheduleTask[];
export declare function buildIntervalEndSecondByDepartureStart(departures: HeadwayDeparture[], intervals: TimeSlotInterval[]): Map<number, number>;
