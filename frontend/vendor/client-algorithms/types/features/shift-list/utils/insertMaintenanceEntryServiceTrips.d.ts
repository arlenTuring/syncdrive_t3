import type { MaintenanceSectionCodeBySection } from './maintenanceSectionCode';
import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { PointTopology } from '../../map-editor/types/pointTopology';
import { type MaintenanceFirstTripOrigin } from './maintenanceFirstTripOrigins';
import type { FeasibilityIssue, GeneratedScheduleTimeline } from './schedule-engine/types';
export declare function insertMaintenanceEntryServiceTrips(args: {
    timelines: GeneratedScheduleTimeline[];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    firstTripOrigins: MaintenanceFirstTripOrigin[];
    maintenanceBody?: Record<string, unknown> | null;
    sectionCodes: MaintenanceSectionCodeBySection | null | undefined;
    minimumRecoveryTimeSeconds: number;
    collisionProtectionSeconds?: number;
    pointTopology?: PointTopology | null;
    warnings: FeasibilityIssue[];
}): GeneratedScheduleTimeline[];
