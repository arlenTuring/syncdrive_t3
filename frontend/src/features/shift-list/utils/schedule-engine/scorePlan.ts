export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/scorePlan';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/scorePlan');
export const scoreSchedulePlan: any = _m.scoreSchedulePlan;
export const comparePlanScores: any = _m.comparePlanScores;
export const formatPlanScore: any = _m.formatPlanScore;
