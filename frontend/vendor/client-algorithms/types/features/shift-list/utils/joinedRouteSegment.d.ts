import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { GeneratedScheduleBlock } from './schedule-engine/types';
export declare function buildJoinedRouteSegment(route: ShiftScheduleSelectedRoute, index: number): ShiftScheduleSelectedRoute | null;
export declare function isJoinedRouteSegment(route: ShiftScheduleSelectedRoute): boolean;
export declare function routeForJoinedBlock<T extends ShiftScheduleSelectedRoute | null | undefined>(block: Pick<GeneratedScheduleBlock, 'entryJoinedAtStationId'>, route: T): T;
