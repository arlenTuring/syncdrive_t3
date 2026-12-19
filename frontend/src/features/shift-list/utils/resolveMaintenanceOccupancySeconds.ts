export type * from '@syncdrive/client-algorithms/features/shift-list/utils/resolveMaintenanceOccupancySeconds';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('resolveMaintenanceOccupancySeconds');
export const resolveMaintenanceOccupancySeconds: any = _m.resolveMaintenanceOccupancySeconds;
