export type * from '@syncdrive/client-algorithms/features/shift-list/utils/resolveMovePathConflicts';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('resolveMovePathConflicts');
export const resolveMovePathConflicts: any = _m.resolveMovePathConflicts;
export const movePathRepairInternals: any = _m.movePathRepairInternals;
