export type * from '@syncdrive/client-algorithms/features/shift-list/utils/generateShiftSchedule';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('generateShiftSchedule');
export const generateShiftSchedule: any = _m.generateShiftSchedule;
