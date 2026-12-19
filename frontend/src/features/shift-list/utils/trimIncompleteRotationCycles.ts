export type * from '@syncdrive/client-algorithms/features/shift-list/utils/trimIncompleteRotationCycles';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('trimIncompleteRotationCycles');
export const trimIncompleteRotationCyclesOnTimelines: any = _m.trimIncompleteRotationCyclesOnTimelines;
