export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/assignRoutes';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/assignRoutes');
export const ROUTE_ASSIGNMENT_ALGORITHM: any = _m.ROUTE_ASSIGNMENT_ALGORITHM;
export const scoreRouteCandidate: any = _m.scoreRouteCandidate;
export const assignPassengerRoutesConstraintGreedy: any = _m.assignPassengerRoutesConstraintGreedy;
export const routeAssignmentAlgorithmId: any = _m.routeAssignmentAlgorithmId;
