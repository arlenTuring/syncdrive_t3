export type ScheduleEngineProgress = {
  stage: string;
  fraction: number;
  message: string;
};
export type ShiftScheduleVariant = 'base' | 'alt';
export declare function generateShiftSchedule(input: unknown): Record<string, any>;
export declare function generateShiftScheduleVariant(
  input: unknown,
  variant: ShiftScheduleVariant
): Record<string, any>;
export declare function needsAlternateVariant(baseResult: unknown): boolean;
export declare function selectShiftScheduleVariant(
  baseResult: unknown,
  altResult: unknown | null,
  options?: { altFailure?: string }
): Record<string, any>;
export declare function setScheduleEngineProgressReporter(
  reporter: ((progress: ScheduleEngineProgress) => void) | null
): void;
export declare const modules: Record<string, Record<string, any>>;
