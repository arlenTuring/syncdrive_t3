import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { GeneratedScheduleBlock, GeneratedSchedulePlan } from './schedule-engine/types';
import type { TimeSlotAttribute, TimeSlotInterval } from '../../time-templates/types/editor';
export declare function sameRowPrecedingYardEndSecond(timelines: GeneratedSchedulePlan['timelines'], block: GeneratedScheduleBlock, candidateStartSecond: number): number | null;
export declare function densifyRouteHeadwaysAfterBerth(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    intervals: TimeSlotInterval[];
    attributes: TimeSlotAttribute[];
    minimumRecoveryTimeSeconds?: number;
    collisionProtectionSeconds?: number;
    notBeforeTimetable?: boolean;
}): GeneratedSchedulePlan['timelines'];
