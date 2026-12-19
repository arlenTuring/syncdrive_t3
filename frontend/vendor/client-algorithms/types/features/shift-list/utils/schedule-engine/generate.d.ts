import { type SearchBudgetLimits } from './searchBudget';
import type { PointTopology } from '../../../map-editor/types/pointTopology';
import type { MapAreaObject } from '../../../map-editor/types/area';
import type { ShiftScheduleCreateDraft } from '../../types/create';
import type { MaintenanceFirstTripOrigin } from '../maintenanceFirstTripOrigins';
import type { GenerateShiftScheduleResult, ShiftScheduleVariant } from './types';
import { normalizeEngineInput, type PassengerTimetableMode } from './normalizeInput';
import type { AssignmentCut } from './normalizeInput';
import type { PlanEvaluationContext } from './evaluatePlan';
import { type ResidualRepairBudget } from './resolveResidualConflicts';
export type GenerateShiftScheduleInput = {
    shiftId?: string;
    draft: ShiftScheduleCreateDraft;
    templateBody: Record<string, unknown>;
    maintenanceTaskBody?: Record<string, unknown> | null;
    turnaroundLimitSeconds?: number | null;
    passengerTimetableMode?: PassengerTimetableMode;
    firstTripOrigins?: MaintenanceFirstTripOrigin[];
    pointTopology?: PointTopology | null;
    areas?: MapAreaObject[] | null;
    residualRepairBudget?: Partial<ResidualRepairBudget>;
    searchBudget?: Partial<SearchBudgetLimits>;
    preferCirculatingVehicles?: boolean;
    standbyEarlyRelease?: boolean;
};
export type ScheduleEngineProgress = {
    stage: 'normalize' | 'geometry' | 'transfer' | 'search' | 'validate';
    message: string;
    fraction: number;
};
export declare function setScheduleEngineProgressReporter(reporter: ((progress: ScheduleEngineProgress) => void) | null): void;
export declare function generateShiftSchedule(input: GenerateShiftScheduleInput): GenerateShiftScheduleResult;
export declare function generateShiftScheduleVariant(rawInput: GenerateShiftScheduleInput, variant: ShiftScheduleVariant): GenerateShiftScheduleResult;
export declare function deriveStandbyReleaseCuts(result: GenerateShiftScheduleResult): AssignmentCut[];
export declare function deriveAssignmentCuts(result: GenerateShiftScheduleResult): AssignmentCut[];
export declare function needsAlternateVariant(base: GenerateShiftScheduleResult): boolean;
export declare function selectShiftScheduleVariant(base: GenerateShiftScheduleResult, alt: GenerateShiftScheduleResult | null, options?: {
    altFailure?: string;
}): GenerateShiftScheduleResult;
export declare function evaluationContextForInput(input: GenerateShiftScheduleInput): {
    ctx: PlanEvaluationContext;
    selectedRoutes: NonNullable<ReturnType<typeof normalizeEngineInput>>['selectedRoutes'];
    pointTopology: NonNullable<ReturnType<typeof normalizeEngineInput>>['pointTopology'];
    maintenanceEntrySlackBySection: NonNullable<ReturnType<typeof normalizeEngineInput>>['maintenanceEntrySlackBySection'];
} | null;
