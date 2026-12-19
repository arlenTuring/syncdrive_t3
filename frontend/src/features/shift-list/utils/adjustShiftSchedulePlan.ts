export type * from '@syncdrive/client-algorithms/features/shift-list/utils/adjustShiftSchedulePlan';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('adjustShiftSchedulePlan');
export const revalidateAdjustedPlan: any = _m.revalidateAdjustedPlan;
export const applyManualBlockStartAdjustment: any = _m.applyManualBlockStartAdjustment;
