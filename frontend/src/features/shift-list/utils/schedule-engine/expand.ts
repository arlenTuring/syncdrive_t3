export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/expand';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/expand');
export const sortTemplateTasks: any = _m.sortTemplateTasks;
export const groupTasksByRow: any = _m.groupTasksByRow;
export const resolveTemplateTasks: any = _m.resolveTemplateTasks;
export const expandRowBlocks: any = _m.expandRowBlocks;
export const ROUTE_ASSIGNMENT_ALGORITHM: any = _m.ROUTE_ASSIGNMENT_ALGORITHM;
