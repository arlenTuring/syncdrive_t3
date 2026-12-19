import type { PointTopology } from '../../map-editor/types/pointTopology';
import type { ShiftScheduleSelectedRoute } from '../types/create';
import { type VehicleTrajectory } from './pathOccupancy';
import { type MaintenanceEntrySlackBySection } from './resolveMaintenanceEntrySlackSeconds';
import { type PlanEvaluationContext } from './schedule-engine/evaluatePlan';
import type { FeasibilityIssue, GeneratedScheduleBlock, GeneratedScheduleTimeline } from './schedule-engine/types';
export type MovePathRepair = {
    timelineRow: number;
    blockId: string;
    label: string;
    shiftSeconds: number;
};
type Window = {
    min: number;
    max: number;
};
type MoveChain = {
    cards: GeneratedScheduleBlock[];
    previous: GeneratedScheduleBlock | null;
    next: GeneratedScheduleBlock | null;
};
declare function chainAround(timeline: GeneratedScheduleTimeline, block: GeneratedScheduleBlock): MoveChain;
declare function shiftWindow(chain: MoveChain, slackBySection: MaintenanceEntrySlackBySection | null | undefined): Window;
declare function chainConflicts(chain: MoveChain, timelineRow: number, shift: number, others: readonly VehicleTrajectory[], topology: PointTopology, aliases: ReadonlyMap<string, string>, bufferSeconds: number): import("./pathOccupancy").PathConflict[];
declare function candidateShifts(chain: MoveChain, timelineRow: number, others: readonly VehicleTrajectory[], window: Window, topology: PointTopology, aliases: ReadonlyMap<string, string>, bufferSeconds: number): number[];
export declare function resolveMovePathConflicts(args: {
    timelines: GeneratedScheduleTimeline[];
    ctx: PlanEvaluationContext;
    selectedRoutes: ShiftScheduleSelectedRoute[];
    maintenanceEntrySlackBySection?: MaintenanceEntrySlackBySection | null;
    warnings?: FeasibilityIssue[];
}): {
    timelines: GeneratedScheduleTimeline[];
    repairs: MovePathRepair[];
    unresolved: number;
};
export declare const movePathRepairInternals: {
    chainAround: typeof chainAround;
    shiftWindow: typeof shiftWindow;
    candidateShifts: typeof candidateShifts;
    chainConflicts: typeof chainConflicts;
};
export {};
