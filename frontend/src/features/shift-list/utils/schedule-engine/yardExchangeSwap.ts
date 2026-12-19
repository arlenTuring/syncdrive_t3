export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/yardExchangeSwap';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/yardExchangeSwap');
export const avoidYardExchangeSwap: any = _m.avoidYardExchangeSwap;
