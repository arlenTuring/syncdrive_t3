import type { PointTopology } from '../../../map-editor/types/pointTopology';
import type { ShiftScheduleSelectedRoute } from '../../types/create';
import type { MaintenanceEntrySlackBySection } from '../resolveMaintenanceEntrySlackSeconds';
import { type PlanEvaluationContext } from './evaluatePlan';
import type { FeasibilityIssue, GeneratedSchedulePlan } from './types';
export type MainlineMoveConversion = {
    timelineRow: number;
    blockIds: string[];
    label: string;
    routeCodes: string[];
    status: 'converted' | 'kept';
    extraSeconds?: number;
    shiftSeconds?: number;
    reason?: string;
};
export declare function convertMainlineMovesToService(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    topology: PointTopology | null | undefined;
    selectedRoutes: ShiftScheduleSelectedRoute[];
    maintenanceEntrySlackBySection?: MaintenanceEntrySlackBySection | null;
    ctx: PlanEvaluationContext;
    warnings: FeasibilityIssue[];
    maxCandidates?: number;
}): {
    timelines: GeneratedSchedulePlan['timelines'];
    conversions: MainlineMoveConversion[];
};
