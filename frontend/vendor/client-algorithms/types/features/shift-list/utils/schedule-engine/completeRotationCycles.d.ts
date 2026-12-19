import type { ScheduleTask, TaskTypeKey, TimeSlotAttribute, TimeSlotInterval } from '../../../time-templates/types/editor';
import type { ShiftScheduleSelectedRoute } from '../../types/create';
import type { FeasibilityIssue } from './types';
import { type MaintenanceEntrySlackBySection } from '../resolveMaintenanceEntrySlackSeconds';
import { type RouteSuccessorPolicy } from './routeSuccessorPolicy';
export declare const ROTATION_CYCLE_COMPLETION_ALGORITHM: "rotation-cycle-completion-v1";
export declare function applyRotationCycleCompletion(args: {
    tasks: ScheduleTask[];
    passengerRoutes: ShiftScheduleSelectedRoute[];
    scheduleRowCount: number;
    minimumRecoveryTimeSeconds: number;
    intervals?: TimeSlotInterval[];
    attributes?: TimeSlotAttribute[];
    maintenanceEntrySlackBySection?: MaintenanceEntrySlackBySection | null;
    emptyIntervalMainlineSlackSeconds?: number;
    yardRotationExitByTaskType?: Partial<Record<TaskTypeKey, string>>;
    successorPolicy?: RouteSuccessorPolicy;
    errors?: FeasibilityIssue[];
}): ScheduleTask[];
export declare function buildRotationCompletionTasks(args: {
    tasks: ScheduleTask[];
    passengerRoutes: ShiftScheduleSelectedRoute[];
    scheduleRowCount: number;
    minimumRecoveryTimeSeconds: number;
    intervals?: TimeSlotInterval[];
    attributes?: TimeSlotAttribute[];
}): ScheduleTask[];
