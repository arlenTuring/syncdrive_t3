export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/completeRotationCycles';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/completeRotationCycles');
export const ROTATION_CYCLE_COMPLETION_ALGORITHM: any = _m.ROTATION_CYCLE_COMPLETION_ALGORITHM;
export const applyRotationCycleCompletion: any = _m.applyRotationCycleCompletion;
export const buildRotationCompletionTasks: any = _m.buildRotationCompletionTasks;
