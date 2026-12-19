import type { PointTopology } from '../../map-editor/types/pointTopology';
import { type ShiftScheduleSelectedRoute } from '../types/create';
import { type RouteSuccessorPolicy } from './schedule-engine/routeSuccessorPolicy';
import type { FeasibilityIssue, GeneratedSchedulePlan } from './schedule-engine/types';
export declare function alignRouteWithMaintenanceEntry(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    topology?: PointTopology | null;
    successorPolicy?: RouteSuccessorPolicy | null;
    warnings?: FeasibilityIssue[];
}): {
    swapped: number;
};
