import type { ScheduleEngineTaskType, ScheduleTask } from '../../../time-templates/types/editor';
import type { ShiftScheduleSelectedRoute, ShiftScheduleStationDwell } from '../../types/create';
import type { RouteSuccessorPolicy } from './routeSuccessorPolicy';
export type ScheduleBlockSource = 'template_bar' | 'transition' | 'dispatch' | 'entry_service' | 'relief_loop' | 'yard_exit_move' | 'yard_entry_move' | 'hold';
export type DwellSlackAdjustment = {
    baseSlackSeconds: number;
    addedSeconds: number;
    stationIndex?: number;
    reason: {
        code: string;
        resourceId: string;
        resourceLabel: string;
        counterpartBlockIds: string[];
        message: string;
    };
    affectedStops: Array<{
        order: number;
        stationId: string;
        stationName: string;
        baseDwellSeconds: number;
        dwellBeforeSeconds: number;
        dwellAfterSeconds: number;
        arrivalBeforeMinute: number;
        departureBeforeMinute: number;
        arrivalAfterMinute: number;
        departureAfterMinute: number;
    }>;
    blockBefore: {
        startMinute: number;
        endMinute: number;
    };
};
export type MidnightJoin = {
    headBlockId: string;
    splitMinute: number;
};
export type GeneratedScheduleBlock = {
    id: string;
    timelineRow: number;
    taskType: ScheduleEngineTaskType;
    label: string;
    templateTaskId?: string;
    routeId?: string;
    routeInstanceId?: string;
    routeName?: string;
    routeCode?: string;
    cycleChainId?: string;
    cycleOriginSecond?: number;
    cycleOriginIntervalId?: string;
    cycleHeadwayTargetSeconds?: number;
    servicePulseId?: string;
    anchorStartMinute: number;
    plannedStartMinute: number;
    plannedEndMinute: number;
    requiredChargingSeconds?: number;
    travelSeconds: number;
    dwellSeconds: number;
    source: ScheduleBlockSource;
    stationDwells?: ShiftScheduleStationDwell[];
    dwellSlackSeconds?: number;
    dwellSlackAdjustment?: DwellSlackAdjustment;
    conflictRetime?: {
        blockBefore: {
            startMinute: number;
            endMinute: number;
        };
        description: string;
        reason: DwellSlackAdjustment['reason'];
    };
    firstTripOriginStationId?: string;
    firstTripOriginLabel?: string;
    entryServiceSectionCode?: string;
    entryJoinedAtStationId?: string;
    entryJoinedAtStationName?: string;
    yardExitFacilityNodeId?: string;
    yardExitFacilityLabel?: string;
    yardExitStationId?: string;
    yardExitStationLabel?: string;
    yardMoveViaLabels?: string[];
    yardMoveViaNodeIds?: string[];
    yardMovePace?: 'min';
    roundJoinSkippedLegs?: number;
    yardFacilityPinned?: boolean;
    yardMoveStops?: Array<{
        stationId: string;
        name: string;
        offsetSeconds: number;
    }>;
    yardExitSectionCode?: string;
    yardExitSectionLabel?: string;
    yardExitAteYardTail?: boolean;
    yardFacilityNodeId?: string;
    yardZoneId?: string;
    yardFacilityLabel?: string;
    yardFacilityStationId?: string;
    yardFacilityUnavailable?: boolean;
    midnightJoin?: MidnightJoin;
    entryServiceBerthCheck?: {
        arriveStationId: string;
        berthClearMinute: number;
        slackSeconds: number;
    };
    yardDispatchPrefix?: string;
    berthArrivalYieldedMinutes?: number;
    headwayPhaseEvened?: boolean;
};
export type FeasibilityViolationCode = 'MISSING_TEMPLATE_TASKS' | 'NO_ROUTE_FOR_TASK_TYPE' | 'MISSING_TRAVEL_TIME' | 'STATION_LEG_TRAVEL_INCOMPLETE' | 'STATION_LEG_TRAVEL_INVALID' | 'STATION_TIMING_INFEASIBLE' | 'STATION_BERTH_COLLISION' | 'FACILITY_SLOT_COLLISION' | 'FACILITY_HANDOVER_GAP' | 'MAINTENANCE_TRANSFER_UNRESOLVED' | 'MAINTENANCE_TRANSFER_REQUIRED_MISSING' | 'VEHICLE_LOCATION_DISCONTINUITY' | 'MOVE_JUNCTION_CONFLICT' | 'MOVE_PATH_CONFLICT' | 'MOVE_PATH_SHIFTED' | 'MOVE_MAINLINE_SERVICE' | 'MOVE_MAINLINE_EMPTY' | 'MAINTENANCE_FACILITY_UNAVAILABLE' | 'MAINTENANCE_FACILITY_YIELDED' | 'MAINTENANCE_ENTRY_EARLY_BLOCKED' | 'ROUTE_ALIGNED_TO_VEHICLE_LOCATION' | 'ROUND_JOINED_MIDWAY' | 'ROUTE_ALIGNED_TO_MAINTENANCE_ENTRY' | 'ROUTE_ORIGIN_AWAY_FROM_VEHICLE' | 'GEOMETRY_NOT_CONVERGED' | 'SCHEDULE_SEARCH_INCOMPLETE' | 'MAINTENANCE_WORK_SHORTENED' | 'MAINTENANCE_WORK_INSUFFICIENT' | 'SCHEDULE_DATA_INCOMPLETE' | 'STATION_BERTH_PROTECTION_GAP' | 'STATION_BERTH_DELAY_SOURCE' | 'GEOMETRY_BEST_ROUND_USED' | 'GEOMETRY_PASS_REVERTED' | 'STATION_BERTH_RELIEF_UNAVAILABLE' | 'STATION_BERTH_ARRIVAL_YIELDED' | 'STATION_BERTH_DELAYED' | 'STATION_BERTH_BACKUP_USED' | 'ANCHOR_CONFLICT' | 'TIMELINE_OVERLAP' | 'HEADWAY_PHYSICAL_IMPOSSIBLE' | 'HEADWAY_BELOW_TARGET' | 'HEADWAY_PHASE_EVENED' | 'UNSERVED_SERVICE_PULSE' | 'SERVICE_DEMAND_UNVERIFIABLE' | 'INSUFFICIENT_TIMELINES' | 'RECOVERY_INSUFFICIENT' | 'ROUTE_SWITCH_BUFFER_INSUFFICIENT' | 'ROUTE_SUCCESSOR_POLICY_INVALID' | 'ROUTE_SUCCESSOR_MISMATCH' | 'ROUTE_INSTANCE_AMBIGUOUS' | 'ROUTE_STATION_DISCONTINUITY' | 'CLOCK_ALIGN_VIOLATION' | 'TURNAROUND_LIMIT_EXCEEDED' | 'ROUTE_ROTATION_OVER_TURNAROUND' | 'ROTATION_CYCLE_INCOMPLETE' | 'MAINTENANCE_DISPATCH_UNREACHABLE' | 'ENTRY_SERVICE_INSERTED' | 'STATION_BERTH_RELIEF_INSERTED' | 'YARD_EXIT_STATION_MISMATCH';
export type FeasibilityIssueKind = 'policy' | 'limit' | 'actionable';
export type FeasibilityIssue = {
    code: FeasibilityViolationCode;
    severity: 'error' | 'warning';
    message: string;
    detail?: Record<string, unknown>;
    kind?: FeasibilityIssueKind;
    guidance?: string;
};
export type GeneratedScheduleTimeline = {
    row: number;
    blocks: GeneratedScheduleBlock[];
};
export type GeneratedSchedulePlan = {
    shiftId?: string;
    generatedAt: string;
    scheduleRowCount: number;
    timelines: GeneratedScheduleTimeline[];
    routeAssignmentAlgorithm?: string;
    timetableGenerationAlgorithm?: string;
    servicePulses?: ServicePulseRecord[];
};
export type ServicePulseRecord = {
    pulseId: string;
    departureSecond: number;
    headwaySeconds: number;
    intervalId: string;
    intervalName?: string;
    routeId: string;
    status: ServicePulseStatus;
    reason?: string;
    rowRejections?: Record<string, string>;
    assignedRow?: number;
    actualStartSecond?: number;
    legCount?: number;
    standbyRelease?: boolean;
};
export type ServicePulseStatus = 'assigned' | 'unserved' | 'no_vehicle' | 'no_service_window';
export type ScheduleServiceMetrics = {
    passengerTripCount: number;
    passengerOccupancySeconds: number;
    servicePulseDemand: number;
    servicePulseUnserved: number;
    servicePulseServedRatio: number | null;
    backupBerthPerTrip: number | null;
    headwayBelowTargetPerTrip: number | null;
    tripsByRow: Record<number, number>;
    tripsByRowSpread: number | null;
};
export type ShiftScheduleFeasibilityReport = {
    ok: boolean;
    errors: FeasibilityIssue[];
    warnings: FeasibilityIssue[];
    metrics?: ScheduleServiceMetrics;
    search?: ScheduleSearchSummary;
    variantSelection?: ScheduleVariantSelection;
    assignmentFeedback?: {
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
    };
};
export type ShiftScheduleVariant = 'base' | 'alt';
export type ScheduleSearchSummary = {
    variant: ShiftScheduleVariant;
    stages?: Array<{
        round: number;
        stage: string;
        elapsedMs: number;
    }>;
    feedbackRounds?: number;
    totalElapsedMs?: number;
    candidates: number;
    evaluations: number;
    duplicatesSkipped: number;
    elapsedMs: number;
    exhaustedBy: 'candidates' | 'evaluations' | 'time' | null;
    limits: {
        maxCandidates: number;
        maxEvaluations: number;
        timeLimitMs: number;
    };
};
export type ScheduleVariantSelection = {
    chosen: ShiftScheduleVariant;
    why: 'compared' | 'alt-has-no-plan' | 'alt-failed' | 'base-fully-served';
    keyOrder: string[];
    baseKey?: number[];
    altKey?: number[];
    safetyNotWorse?: boolean;
    baseSearch?: ScheduleSearchSummary;
    altSearch?: ScheduleSearchSummary;
    altFailure?: string;
};
export type PlanAdjustHistoryEntry = {
    plan: GeneratedSchedulePlan;
    feasibilityReport: ShiftScheduleFeasibilityReport;
};
export type GenerateShiftScheduleResult = {
    plan: GeneratedSchedulePlan | null;
    report: ShiftScheduleFeasibilityReport;
};
export type SchedulingContext = {
    shiftId?: string;
    scheduleRowCount: number;
    passengerRoutes: ShiftScheduleSelectedRoute[];
    minimumRecoveryTimeSeconds: number;
    successorPolicy?: RouteSuccessorPolicy;
};
export type ShiftScheduleMaintenanceTaskBinding = {
    taskId: string;
    taskName: string;
    skipped: boolean;
    body: Record<string, unknown> | null;
    entrySlackFingerprint?: string;
    sectionCodeFingerprint?: string;
    usageStatus?: string;
    sourceUpdatedAt?: string;
    boundAt: string;
};
export declare const CURRENT_SHIFT_SCHEDULE_OUTPUT_VERSION = 8;
export type ShiftScheduleStoredOutput = {
    outputVersion: number;
    generatedAt: string;
    plan: GeneratedSchedulePlan | null;
    feasibilityReport: ShiftScheduleFeasibilityReport;
    maintenanceTaskBinding: ShiftScheduleMaintenanceTaskBinding;
    timeTemplateRef: {
        templateId: string;
        templateName: string;
        emptyIntervalMainlineSlackSeconds?: number;
    };
    routeGroupsRef: {
        mapId: string;
        selectedRouteIds: string[];
        paramsFingerprint?: string;
    };
    planAdjustHistory?: PlanAdjustHistoryEntry[];
    planAdjustHistoryIndex?: number;
    publishCheck?: {
        checkedAt: string;
        planFingerprint: string;
        settingsFingerprint?: string;
        topologyFingerprint?: string;
        publishSafe: boolean;
        publishBlockingCount: number;
        publishBlockingByCode: Record<string, number>;
    };
};
export type ResolvedTemplateTask = {
    task: ScheduleTask;
    route: ShiftScheduleSelectedRoute | null;
    occupancySeconds: number;
    travelSeconds: number;
    dwellSeconds: number;
};
export { pushIssue } from './feasibilityIssueMeta';
export declare function minuteToSecond(minute: number): number;
export declare function secondToMinute(second: number): number;
