export type * from '@syncdrive/client-algorithms/features/shift-list/utils/moveConflictSolver';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('moveConflictSolver');
export const solveMoveShifts: any = _m.solveMoveShifts;
export const moveConflictSolverInternals: any = _m.moveConflictSolverInternals;
