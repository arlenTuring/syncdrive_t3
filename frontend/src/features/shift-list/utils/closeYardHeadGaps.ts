export type * from '@syncdrive/client-algorithms/features/shift-list/utils/closeYardHeadGaps';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('closeYardHeadGaps');
export const closeYardHeadGaps: any = _m.closeYardHeadGaps;
