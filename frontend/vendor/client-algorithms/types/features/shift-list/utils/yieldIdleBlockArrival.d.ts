import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { FeasibilityIssue, GeneratedSchedulePlan } from './schedule-engine/types';
export declare function yieldIdleBlockArrival(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    collisionProtectionSeconds: number;
    warnings?: FeasibilityIssue[];
    accept?: () => boolean;
}): {
    shifted: number;
};
