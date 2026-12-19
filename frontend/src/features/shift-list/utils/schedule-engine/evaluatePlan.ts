export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/evaluatePlan';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/evaluatePlan');
export const violationFromIssue: any = _m.violationFromIssue;
export const collectPlanViolations: any = _m.collectPlanViolations;
export const compareViolations: any = _m.compareViolations;
