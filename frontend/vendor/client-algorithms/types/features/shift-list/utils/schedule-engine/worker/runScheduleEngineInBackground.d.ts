import type { GenerateShiftScheduleInput, ScheduleEngineProgress } from '../generate';
import type { GenerateShiftScheduleResult } from '../types';
export type { ScheduleEngineProgress };
export declare class ScheduleEngineCancelledError extends Error {
    constructor();
}
export declare function runScheduleEngineInBackground(input: GenerateShiftScheduleInput, options?: {
    signal?: AbortSignal;
    onProgress?: (progress: ScheduleEngineProgress) => void;
}): Promise<GenerateShiftScheduleResult>;
