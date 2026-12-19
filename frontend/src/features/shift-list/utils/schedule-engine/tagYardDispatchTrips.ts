export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/tagYardDispatchTrips';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/tagYardDispatchTrips');
export const isYardPrecededByMainlinePassenger: any = _m.isYardPrecededByMainlinePassenger;
export const resolveYardDispatchPrefixForBlock: any = _m.resolveYardDispatchPrefixForBlock;
export const tagYardDispatchTrips: any = _m.tagYardDispatchTrips;
export const scrubMidMainlineDispatchArtifacts: any = _m.scrubMidMainlineDispatchArtifacts;
