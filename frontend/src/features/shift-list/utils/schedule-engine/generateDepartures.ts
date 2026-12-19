export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/generateDepartures';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/generateDepartures');
export const TIMETABLE_GENERATION_ALGORITHM: any = _m.TIMETABLE_GENERATION_ALGORITHM;
export const generateDeparturesFromHeadway: any = _m.generateDeparturesFromHeadway;
export const generateDirectionalDeparturesFromHeadway: any = _m.generateDirectionalDeparturesFromHeadway;
export const assignDeparturesToEarliestTimeline: any = _m.assignDeparturesToEarliestTimeline;
export const buildIntervalEndSecondByDepartureStart: any = _m.buildIntervalEndSecondByDepartureStart;
