import type { GenerateShiftScheduleInput } from './schedule-engine/generate';
import type { FeasibilityIssue } from './schedule-engine/types';
export declare function checkScheduleInputData(input: GenerateShiftScheduleInput): FeasibilityIssue[];
