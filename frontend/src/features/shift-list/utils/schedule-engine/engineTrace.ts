export type * from '@syncdrive/client-algorithms/features/shift-list/utils/schedule-engine/engineTrace';
import { loadServerScheduleModule } from './serverModuleLoader';
const _m: Record<string, any> = typeof window !== 'undefined' && typeof document !== 'undefined' ? {} : loadServerScheduleModule('schedule-engine/engineTrace');
export const setEngineTraceSink: any = _m.setEngineTraceSink;
export const engineTraceEnabled: any = _m.engineTraceEnabled;
export const engineTrace: any = _m.engineTrace;
