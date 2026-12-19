import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { RouteSuccessorPolicy } from './schedule-engine/routeSuccessorPolicy';
import type { FeasibilityIssue, GeneratedScheduleTimeline } from './schedule-engine/types';
export declare function relievePlatformIdleWithSecondaryEdge(args: {
    timelines: GeneratedScheduleTimeline[];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    successorPolicy?: RouteSuccessorPolicy | null;
    minimumRecoveryTimeSeconds: number;
    collisionProtectionSeconds: number;
    warnings: FeasibilityIssue[];
}): GeneratedScheduleTimeline[];
