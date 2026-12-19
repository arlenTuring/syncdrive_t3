export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/roundJoin';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/roundJoin');
export const roundJoinNote: any = _m.roundJoinNote;
export const listOnlineBoundaries: any = _m.listOnlineBoundaries;
export const emptyRunSecondsToTripOrigin: any = _m.emptyRunSecondsToTripOrigin;
export const applyRoundJoinAtYardExit: any = _m.applyRoundJoinAtYardExit;
export const reconcileRoundJoinWithYardLocations: any = _m.reconcileRoundJoinWithYardLocations;
