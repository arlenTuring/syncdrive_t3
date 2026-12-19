import type { ShiftScheduleSelectedRoute } from '../../types/create';
import type { MaintenanceSectionCodeBySection } from '../maintenanceSectionCode';
import type { MaintenanceFirstTripOrigin } from '../maintenanceFirstTripOrigins';
import type { GeneratedScheduleTimeline, GeneratedScheduleBlock } from './types';
export declare function isYardPrecededByMainlinePassenger(sorted: GeneratedScheduleBlock[], yardIndex: number): boolean;
export declare function resolveYardDispatchPrefixForBlock(args: {
    yardBlock: GeneratedScheduleBlock;
    passengerBlock: GeneratedScheduleBlock;
    origins?: MaintenanceFirstTripOrigin[];
    maintenanceBody?: Record<string, unknown> | null | undefined;
    sectionCodes: MaintenanceSectionCodeBySection | null | undefined;
    selectedRoutes?: ShiftScheduleSelectedRoute[];
}): string | null;
export declare function tagYardDispatchTrips(args: {
    timelines: GeneratedScheduleTimeline[];
    origins?: MaintenanceFirstTripOrigin[];
    maintenanceBody?: Record<string, unknown> | null | undefined;
    sectionCodes: MaintenanceSectionCodeBySection | null | undefined;
    selectedRoutes?: ShiftScheduleSelectedRoute[];
}): GeneratedScheduleTimeline[];
export declare function scrubMidMainlineDispatchArtifacts(timelines: GeneratedScheduleTimeline[]): GeneratedScheduleTimeline[];
