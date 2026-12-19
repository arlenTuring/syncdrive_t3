import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { GeneratedSchedulePlan } from './schedule-engine/types';
import type { TimeSlotAttribute, TimeSlotInterval } from '../../time-templates/types/editor';
export declare function repairRouteHeadwaysBelowTarget(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    intervals: TimeSlotInterval[];
    attributes: TimeSlotAttribute[];
    minimumRecoveryTimeSeconds?: number;
    collisionProtectionSeconds?: number;
    maxPushSeconds?: number;
}): GeneratedSchedulePlan['timelines'];
