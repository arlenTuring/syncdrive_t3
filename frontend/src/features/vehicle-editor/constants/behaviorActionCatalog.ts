import i18n from '../../../i18n';
import { resolveDashboardIconUrl } from '../../dashboard/constants/iconLibrary';
import type { RouteActionIconRule } from '../../dashboard/types';

export interface VehicleBehaviorActionDef {
  code: string;
  readonly label: string;
  iconFile: string;
}

const CATALOG_ITEMS: ReadonlyArray<{ code: string; iconFile: string }> = [
  { code: 'enter', iconFile: 'behaviors/enter.svg' },
  { code: 'exit', iconFile: 'behaviors/exit.svg' },
  { code: 'music', iconFile: 'behaviors/music.svg' },
  { code: 'door_open', iconFile: 'behaviors/door_open.svg' },
  { code: 'door_close', iconFile: 'behaviors/door_close.svg' },
  { code: 'signal', iconFile: 'behaviors/traffic_light.svg' },
  { code: 'alert', iconFile: 'behaviors/warning.svg' },
  { code: 'dispatch', iconFile: 'behaviors/dispatch.svg' },
  { code: 'charging', iconFile: 'behaviors/charging.svg' },
  { code: 'wash', iconFile: 'behaviors/wash.svg' },
  { code: 'maintenance', iconFile: 'behaviors/maintain.svg' },
  { code: 'repair', iconFile: 'behaviors/repair.svg' },
  { code: 'parking', iconFile: 'behaviors/park.svg' },
];

/** 與 public/vehicle-editor/behaviors/ 內 SVG 一一對應 */
export const VEHICLE_BEHAVIOR_ACTION_CATALOG: VehicleBehaviorActionDef[] = CATALOG_ITEMS.map(
  ({ code, iconFile }) => ({
    code,
    iconFile,
    get label() {
      return i18n.t(`shiftRecords.capabilityModal.legend.${code}`);
    },
  }),
);

const LEGACY_ICON_TO_BEHAVIOR: Record<string, string> = {
  'music.png': 'behaviors/music.svg',
  'door-open.png': 'behaviors/door_open.svg',
  'door_close.png': 'behaviors/door_close.svg',
  'door-open': 'behaviors/door_open.svg',
  'door_close.svg': 'behaviors/door_close.svg',
  'door-close.png': 'behaviors/door_close.svg',
  'signal.png': 'behaviors/traffic_light.svg',
  'alert.png': 'behaviors/warning.svg',
  'dispatch.png': 'behaviors/dispatch.svg',
  'charging.png': 'behaviors/charging.svg',
  'wash.png': 'behaviors/wash.svg',
  'maintenance.png': 'behaviors/maintain.svg',
  'repair.png': 'behaviors/repair.svg',
  'parking.png': 'behaviors/park.svg',
  'enter.png': 'behaviors/enter.svg',
  'exit.png': 'behaviors/exit.svg',
};

export function migrateBehaviorIconFile(iconFile: string): string {
  const v = iconFile.trim();
  if (!v) return v;
  if (v.startsWith('behaviors/')) return v;
  const base = v.split('/').pop() ?? v;
  return LEGACY_ICON_TO_BEHAVIOR[base] ?? LEGACY_ICON_TO_BEHAVIOR[v] ?? v;
}

export function buildVehicleBehaviorActionRules(
  sourceVarKey = 'operation_action',
): RouteActionIconRule[] {
  return VEHICLE_BEHAVIOR_ACTION_CATALOG.map((a, i) => ({
    id: `op-${a.code}`,
    label: a.label,
    sourceVarKey,
    matchOp: 'eq' as const,
    threshold: a.code,
    iconFile: a.iconFile,
    priority: i,
  }));
}

/** 編輯時預設顯示第一條規則圖示，方便拖曳定位 */
export function defaultBehaviorIconUrl(rules: RouteActionIconRule[] | undefined): string | null {
  const sorted = [...(rules ?? [])].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
  const first = sorted.find((r) => r.iconFile?.trim());
  if (first) {
    const url = resolveDashboardIconUrl(first.iconFile);
    if (url) return url;
  }
  const catalog = VEHICLE_BEHAVIOR_ACTION_CATALOG[0];
  return catalog ? resolveDashboardIconUrl(catalog.iconFile) : null;
}

/** 編輯／示意：依 actionSlot 或第一條規則選代表圖示 */
export function behaviorEditPreviewUrl(
  rules: RouteActionIconRule[] | undefined,
  actionSlot?: number,
): string | null {
  const sorted = [...(rules ?? [])].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
  if (actionSlot !== undefined) {
    const rule = sorted[actionSlot] ?? sorted.find((r) => r.iconFile?.trim());
    if (rule?.iconFile?.trim()) {
      const url = resolveDashboardIconUrl(rule.iconFile);
      if (url) return url;
    }
  }
  return defaultBehaviorIconUrl(rules);
}

export function migrateBehaviorActionRules(
  rules: RouteActionIconRule[] | undefined,
): RouteActionIconRule[] {
  if (!rules?.length) return buildVehicleBehaviorActionRules();
  return rules.map((rule) => ({
    ...rule,
    iconFile: migrateBehaviorIconFile(rule.iconFile),
  }));
}
