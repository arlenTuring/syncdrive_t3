export type * from '@syncdrive/client-algorithms/features/shift-list/utils/shiftScheduleEngine';
export { serializeGeneratedSchedulePlan } from '@syncdrive/client-algorithms/features/shift-list/utils/shiftScheduleEngine';
export function generateShiftSchedule(input: any): any {
  const proc = (globalThis as Record<string, any>).process;
  const mod = proc.getBuiltinModule('node:module');
  const p = proc.getBuiltinModule('node:path');
  const f = proc.getBuiltinModule('node:fs');
  const req = mod.createRequire(p.join(proc.cwd(), 'package.json'));
  const c1 = p.resolve(proc.cwd(), '../backend/vendor/schedule-engine-core');
  const c2 = p.resolve(proc.cwd(), 'backend/vendor/schedule-engine-core');
  return req(f.existsSync(c1) ? c1 : c2).generateShiftSchedule(input);
}
