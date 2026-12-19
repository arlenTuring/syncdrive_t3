import type { ShiftScheduleSelectedRoute } from '../../types/create';
import type { TimeSlotAttribute, TimeSlotInterval } from '../../../time-templates/types/editor';
import type { GeneratedSchedulePlan } from './types';
export type PlanScore = {
    vector: number[];
    detail: {
        hardErrorCount: number;
        protectionGapPairs: number;
        facilityHandoverGaps: number;
        headwayBelowTargetCount: number;
        passengerTripCount: number;
        tripSpreadAcrossRows: number;
    };
};
export declare function scoreSchedulePlan(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    intervals: TimeSlotInterval[];
    attributes: TimeSlotAttribute[];
    routeById: Map<string, ShiftScheduleSelectedRoute>;
    collisionProtectionSeconds: number;
    scheduleRowCount: number;
}): PlanScore;
export declare function comparePlanScores(a: PlanScore, b: PlanScore): number;
export declare function formatPlanScore(score: PlanScore): string;
