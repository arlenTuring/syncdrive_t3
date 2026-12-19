import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { FeasibilityIssue, GeneratedSchedulePlan } from './schedule-engine/types';
export declare function evenOutRouteHeadwayPhase(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    minimumRecoveryTimeSeconds: number;
    collisionProtectionSeconds: number;
    warnings?: FeasibilityIssue[];
}): {
    adjusted: number;
};
