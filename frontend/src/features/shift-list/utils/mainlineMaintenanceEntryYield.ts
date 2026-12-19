export type * from '@syncdrive/client-algorithms/features/shift-list/utils/mainlineMaintenanceEntryYield';
import { loadServerScheduleModule } from './schedule-engine/serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('mainlineMaintenanceEntryYield');
export const applyMainlineMaintenanceEntryYield: any = _m.applyMainlineMaintenanceEntryYield;
export const pushPassengerPastPrecedingYard: any = _m.pushPassengerPastPrecedingYard;
