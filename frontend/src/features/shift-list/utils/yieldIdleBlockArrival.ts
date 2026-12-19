export type * from '@syncdrive/client-algorithms/features/shift-list/utils/yieldIdleBlockArrival';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('yieldIdleBlockArrival');
export const yieldIdleBlockArrival: any = _m.yieldIdleBlockArrival;
