export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/normalizeInput';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/normalizeInput');
export const STANDBY_RELEASE_CUT_ROW: any = _m.STANDBY_RELEASE_CUT_ROW;
export const servicePulseIdOf: any = _m.servicePulseIdOf;
export const normalizeEngineInput: any = _m.normalizeEngineInput;
