import i18n from '../../i18n';
import { enFleetMap } from '../../i18n/locales/sections/fleetMap.en';
import { zhFleetMap } from '../../i18n/locales/sections/fleetMap.zh';

const PHASE_CODES = new Set<string>(Object.keys(zhFleetMap.vehicleRealtime.phase));

export function vehiclePhaseLabel(value: unknown, language: string): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const code = value.trim().toUpperCase();
  if (!PHASE_CODES.has(code)) return value;
  const key = `vehicleRealtime.phase.${code}`;
  if (i18n.exists(key, { lng: language })) {
    return i18n.t(key, { lng: language });
  }
  const table = language.startsWith('en')
    ? enFleetMap.vehicleRealtime.phase
    : zhFleetMap.vehicleRealtime.phase;
  return table[code as keyof typeof table] ?? value;
}
