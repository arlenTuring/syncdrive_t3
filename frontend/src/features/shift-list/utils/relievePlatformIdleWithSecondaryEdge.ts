export type * from '@syncdrive/client-algorithms/features/shift-list/utils/relievePlatformIdleWithSecondaryEdge';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('relievePlatformIdleWithSecondaryEdge');
export const relievePlatformIdleWithSecondaryEdge: any = _m.relievePlatformIdleWithSecondaryEdge;
