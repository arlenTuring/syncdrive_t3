import { SearchBudget } from './searchBudget';
import { type ShiftScheduleSelectedRoute } from '../../types/create';
import { type PlanEvaluationContext } from './evaluatePlan';
import type { DwellSlackAdjustment, FeasibilityIssue, GeneratedScheduleBlock, GeneratedSchedulePlan } from './types';
export declare function isRemovableParkCard(block: GeneratedScheduleBlock): boolean;
export type ReplanRows = (timelines: GeneratedSchedulePlan['timelines'], rows: ReadonlySet<number>) => {
    timelines: GeneratedSchedulePlan['timelines'];
    warnings: FeasibilityIssue[];
};
export type ResidualRepairBudget = {
    maxDepth: number;
    maxIntroducedPerStep: number;
    maxFollowUpsPerStep: number;
    maxEvaluations: number;
};
export declare const DEFAULT_RESIDUAL_REPAIR_BUDGET: ResidualRepairBudget;
export type TripEdit = {
    timelineRow: number;
    changes: Array<{
        blockId: string;
        fromStartMinute: number;
        fromEndMinute: number;
        toStartMinute: number;
        toEndMinute: number;
    }>;
    targetKey: string;
    description: string;
};
export type ConflictAttempt = {
    targetKey: string;
    code: string;
    resource: string;
    blockIds: string[];
    outcome: 'resolved' | 'not_found';
    searchIncomplete?: boolean;
    candidatesTried: number;
    rejectedSamples: string[];
};
export type ResidualRepairResult = {
    timelines: GeneratedSchedulePlan['timelines'];
    applied: TripEdit[];
    warnings: FeasibilityIssue[];
    attempts: ConflictAttempt[];
    evaluations: number;
    budgetExhausted: boolean;
};
type Plan = GeneratedSchedulePlan['timelines'];
export declare function shiftTripInCopy(timelines: Plan, blockId: string, startShiftMinutes: number, endShiftMinutes: number, ctx: PlanEvaluationContext, description: string): {
    timelines: Plan;
    description: string;
} | null;
export declare function terminalHoldOfTrip(trip: GeneratedScheduleBlock, ctx: PlanEvaluationContext): {
    terminalStationId: string;
    terminalStationName: string;
    holdIndex: number;
    holdStationId: string;
    holdStationName: string;
} | null;
export declare function holdTripAtStationInCopy(timelines: Plan, blockId: string, addSeconds: number, stationIndex: number, ctx: PlanEvaluationContext, description: string, reason: DwellSlackAdjustment['reason']): {
    timelines: Plan;
    description: string;
} | null;
export declare function rerouteTripInCopy(timelines: Plan, blockId: string, ctx: PlanEvaluationContext): Array<{
    timelines: Plan;
    description: string;
    fromRoute: ShiftScheduleSelectedRoute;
    toRoute: ShiftScheduleSelectedRoute;
}>;
export declare function joinRoundLaterInCopy(timelines: Plan, firstTripBlockId: string): Array<{
    timelines: Plan;
    description: string;
    timelineRow: number;
    joinBlockId: string;
    dropped: GeneratedScheduleBlock[];
}>;
export declare function rerouteBerthPairInCopy(timelines: Plan, arrivingBlockId: string, ctx: PlanEvaluationContext): Array<{
    timelines: Plan;
    description: string;
    fromRoutes: [ShiftScheduleSelectedRoute, ShiftScheduleSelectedRoute];
    toRoutes: [ShiftScheduleSelectedRoute, ShiftScheduleSelectedRoute];
}>;
export declare function resolveResidualConflicts(args: {
    timelines: Plan;
    ctx: PlanEvaluationContext;
    replanRows?: ReplanRows;
    budget?: ResidualRepairBudget;
    searchBudget?: SearchBudget;
}): ResidualRepairResult;
export declare function formatTripEdit(edit: TripEdit): string;
export {};
