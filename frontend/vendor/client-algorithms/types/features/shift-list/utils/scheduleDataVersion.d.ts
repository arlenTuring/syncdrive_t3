import type { ScheduleDataCheckRecord, ShiftScheduleCreateDraft } from '../types/create';
import type { GenerateShiftScheduleInput } from './schedule-engine/generate';
import type { FeasibilityIssue } from './schedule-engine/types';
export type { ScheduleDataCheckRecord };
export declare function resolveScheduleDataSelectionKey(draft: ShiftScheduleCreateDraft): string;
export declare function fingerprintScheduleEngineInput(input: GenerateShiftScheduleInput): string;
export declare function verifyScheduleDataVersion(draft: ShiftScheduleCreateDraft, input: GenerateShiftScheduleInput): FeasibilityIssue | null;
