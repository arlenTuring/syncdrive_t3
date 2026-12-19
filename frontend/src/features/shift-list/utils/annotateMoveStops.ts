export type * from '@syncdrive/client-algorithms/features/shift-list/utils/annotateMoveStops';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('annotateMoveStops');
export const annotateMoveStops: any = _m.annotateMoveStops;
