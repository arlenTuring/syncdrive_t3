import type { ShiftScheduleCreateDraft } from '../types/create';
import type { MaintenanceFirstTripOrigin } from './maintenanceFirstTripOrigins';
import type { FeasibilityIssue, GenerateShiftScheduleResult } from './schedule-engine/types';
import type { TimeSlotAttribute, TimeSlotInterval } from '../../time-templates/types/editor';
export declare function buildScheduleEngineLogPayload(args: {
    draft: ShiftScheduleCreateDraft;
    result: GenerateShiftScheduleResult;
    firstTripOrigins: MaintenanceFirstTripOrigin[];
    maintenanceBody?: Record<string, unknown> | null;
    mapId: string;
    shiftId?: string;
    intervals?: TimeSlotInterval[];
    attributes?: TimeSlotAttribute[];
}): {
    meta: {
        loggedAt: string;
        shiftId: string | null;
        shiftName: string | null;
        creationMode: import("../types/create").ShiftScheduleCreationMode;
        mapId: string;
        templateId: string;
        templateName: string;
        maintenanceTaskId: string | null;
        maintenanceTaskName: string | null;
        routeAssignmentAlgorithm: string | null;
        timetableGenerationAlgorithm: string | null;
    };
    input: {
        selectedRoutes: {
            executionOrder: number;
            routeId: string;
            routeInstanceId: string;
            routeCode: string | null;
            routeName: string;
            groupName: string;
            stationCount: number;
            startStationId: string;
            endStationId: string;
            stationIds: string[];
            stationDwells: {
                stationId: string;
                stationName: string;
                dwellSeconds: number | null;
                dwellMode: import("../types/create").ShiftStationDwellMode | null;
            }[];
            avgTravelTimeSeconds: number | null;
            minTravelTimeSeconds: number | null;
            switchBufferAfterSeconds: number;
            dwellSlackSeconds: number;
        }[];
        minimumRecoveryTimeSeconds: number | null;
        intervals: {
            id: string;
            attributeId: string;
            name: string;
            startTime: string;
            endTime: string;
        }[];
        attributes: {
            id: string;
            name: string;
            headwaySeconds: number | null;
            capacityPphpd: number;
        }[];
        throughAnchors: {
            startStationIds: string[];
            endStationIds: string[];
            verifiedPathCount: number;
            preferredThroughCycleId: string | null;
            hasVerifiedFingerprint: boolean;
        };
        routeRelationGraph: {
            nodeCount: number;
            linkCount: number;
            links: {
                from: string;
                to: string;
                nextKind: string;
                fromInstanceId: string;
                toInstanceId: string;
            }[];
        };
        emptyIntervalMainlineSlackSeconds: string;
        maintenanceEntrySlackBySection: import("./resolveMaintenanceEntrySlackSeconds").MaintenanceEntrySlackBySectionInput | null;
        maintenanceSectionCodeBySection: import("./maintenanceSectionCode").MaintenanceSectionCodeBySection | null;
        firstTripOrigins: {
            stationId: string;
            label: string;
            facilityLabels: string[];
        }[];
        yardPostTaskPolicy: {
            rotationExitByTaskType: Partial<Record<import("../../time-templates/types/editor").TaskTypeKey, string>>;
            servicing: import("./maintenancePostTaskPolicy").YardPostTaskPolicy;
        };
    };
    report: {
        ok: boolean;
        errorCount: number;
        warningCount: number;
        errorsByCode: Record<string, number>;
        warningsByCode: Record<string, number>;
        errors: FeasibilityIssue[];
        warnings: FeasibilityIssue[];
        acceptance: import("./scheduleAcceptance").ScheduleAcceptanceSummary;
        search: import("./schedule-engine/types").ScheduleSearchSummary | undefined;
        variantSelection: import("./schedule-engine/types").ScheduleVariantSelection | undefined;
        assignmentFeedback: {
            cuts: Array<{
                pulseId: string;
                row: number;
                reason: string;
            }>;
            rounds: Array<{
                round: number;
                cuts: Array<{
                    pulseId: string;
                    row: number;
                    reason: string;
                }>;
                adopted: boolean;
                before: number[];
                after: number[];
            }>;
        } | undefined;
    };
    plan: {
        generatedAt: string;
        scheduleRowCount: number;
        timelines: {
            row: number;
            blockCount: number;
            blocks: {
                id: string;
                firstTripOrigin?: string | undefined;
                entryServiceSectionCode?: string | undefined;
                time: string;
                anchor: string;
                taskType: import("../../time-templates/types/editor").ScheduleEngineTaskType;
                source: import("./shiftScheduleEngine.types").ScheduleBlockSource;
                routeCode: string | null;
                routeId: string | null;
                routeInstanceId: string | null;
                label: string;
            }[];
        }[];
    } | null;
};
export declare function postScheduleEngineLog(args: {
    label: string;
    payload: unknown;
    backendUrl: string;
    maxBytes?: number;
}): Promise<void>;
