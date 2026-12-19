export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/searchBudget';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/searchBudget');
export const DEFAULT_SEARCH_BUDGET_LIMITS: any = _m.DEFAULT_SEARCH_BUDGET_LIMITS;
export const SearchBudget: any = _m.SearchBudget;
export const planStateKey: any = _m.planStateKey;
