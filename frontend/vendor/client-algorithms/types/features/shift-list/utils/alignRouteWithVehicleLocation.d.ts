import type { PointTopology } from '../../map-editor/types/pointTopology';
import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { MaintenanceFirstTripOrigin } from './maintenanceFirstTripOrigins';
import type { RouteSuccessorPolicy } from './schedule-engine/routeSuccessorPolicy';
import type { FeasibilityIssue, GeneratedSchedulePlan } from './schedule-engine/types';
export declare function alignRouteWithVehicleLocation(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    successorPolicy?: RouteSuccessorPolicy | null;
    topology?: PointTopology | null;
    firstTripOrigins?: MaintenanceFirstTripOrigin[];
    warnings?: FeasibilityIssue[];
}): {
    swapped: number;
};
