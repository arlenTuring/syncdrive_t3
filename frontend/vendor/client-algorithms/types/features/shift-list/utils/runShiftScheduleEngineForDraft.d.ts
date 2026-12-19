import { parseStoredTemplateBody } from '../../time-templates/types/editor';
import type { ScheduleDataCheckRecord, ShiftScheduleCreateDraft } from '../types/create';
import { buildMaintenanceFirstTripOriginsFromTopology } from './maintenanceFirstTripOrigins';
import { type GenerateShiftScheduleResult } from './shiftScheduleEngine';
import { type ScheduleEngineProgress } from './schedule-engine/worker/runScheduleEngineInBackground';
import type { GenerateShiftScheduleInput } from './schedule-engine/generate';
import type { FeasibilityIssue } from './schedule-engine/types';
export type RunShiftScheduleEngineOptions = {
    shiftId?: string;
    backendUrl?: string;
    signal?: AbortSignal;
    onProgress?: (progress: ScheduleEngineProgress) => void;
};
type EngineInputForDraft = {
    ok: true;
    engineInput: GenerateShiftScheduleInput;
    mapId: string;
    firstTripOrigins: ReturnType<typeof buildMaintenanceFirstTripOriginsFromTopology>;
    maintenanceTaskBody: Record<string, unknown> | null;
    parsed: ReturnType<typeof parseStoredTemplateBody>;
} | {
    ok: false;
    issue: FeasibilityIssue;
};
export declare function buildScheduleEngineInputForDraft(draft: ShiftScheduleCreateDraft, options?: {
    shiftId?: string;
    backendUrl?: string;
}): Promise<EngineInputForDraft>;
export declare function checkDraftScheduleData(draft: ShiftScheduleCreateDraft, options?: {
    backendUrl?: string;
}): Promise<ScheduleDataCheckRecord>;
export declare function runShiftScheduleEngineForDraft(draft: ShiftScheduleCreateDraft, options?: RunShiftScheduleEngineOptions): Promise<GenerateShiftScheduleResult>;
export {};
