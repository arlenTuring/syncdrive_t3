import type { ScheduleTask, TaskTypeKey } from '../../../time-templates/types/editor';
import type { ShiftScheduleSelectedRoute } from '../../types/create';
import { routeAssignmentAlgorithmId, type RouteSuccessorPolicy } from './routeSuccessorPolicy';
export declare const ROUTE_ASSIGNMENT_ALGORITHM: "constraint-greedy-v1";
export type RouteAssignmentAlgorithm = typeof ROUTE_ASSIGNMENT_ALGORITHM | 'route-assignment-relation-graph-v1';
export { routeAssignmentAlgorithmId };
export type RouteAssignmentDecision = {
    taskId: string;
    route: ShiftScheduleSelectedRoute;
    occupancySeconds: number;
    travelSeconds: number;
    dwellSeconds: number;
    score: number;
    feasible: boolean;
};
export declare function scoreRouteCandidate(args: {
    route: ShiftScheduleSelectedRoute;
    occupancySeconds: number;
    travelSeconds: number;
    startSecond: number;
    nextAnchorSecond: number | null;
    previousRouteId: string | null;
    previousRoute?: ShiftScheduleSelectedRoute | null;
    previousEndSecond: number | null;
    previousSwitchBufferSeconds: number;
    minimumRecoveryTimeSeconds: number;
    usageCount: number;
    rotationRoutes?: ShiftScheduleSelectedRoute[];
}): {
    score: number;
    feasible: boolean;
};
export declare function assignPassengerRoutesConstraintGreedy(args: {
    passengerTasksByRow: Map<number, ScheduleTask[]>;
    passengerRoutes: ShiftScheduleSelectedRoute[];
    minimumRecoveryTimeSeconds: number;
    allTasksByRow?: Map<number, ScheduleTask[]>;
    yardRotationExitByTaskType?: Partial<Record<TaskTypeKey, string>>;
    successorPolicy?: RouteSuccessorPolicy;
}): Map<string, RouteAssignmentDecision>;
