export type * from '@syncdrive/client-algorithms/features/shift-list/utils/fillYardHoldGaps';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('fillYardHoldGaps');
export const rebuildRowHoldCards: any = _m.rebuildRowHoldCards;
export const fillYardHoldGaps: any = _m.fillYardHoldGaps;
