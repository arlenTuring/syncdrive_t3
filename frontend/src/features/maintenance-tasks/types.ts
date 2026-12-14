import type { BadgeTone } from '../../components/ui';
import i18n from '../../i18n';

export type UsageStatusKey = 'idle' | 'in_use';

export type MaintenanceTaskListItem = {
  task_id: string;
  name: string;
  usage_status: UsageStatusKey;
  usage_status_label: string;
  created_at: string;
  updated_at: string;
  /** 版本比對用（BUG-075） */
  revision?: string;
};

export const USAGE_STATUS_OPTIONS: Array<{ value: UsageStatusKey | 'all'; readonly label: string }> = [
  { value: 'all', get label() { return i18n.t('common.selectUsageStatus'); } },
  { value: 'in_use', get label() { return i18n.t('common.usageStatus.in_use'); } },
  { value: 'idle', get label() { return i18n.t('common.usageStatus.idle'); } },
];

/** 狀態標籤的語意（顏色由設計系統決定，見 components/ui 的 BadgeTone） */
export const USAGE_TAG_TONE: Record<UsageStatusKey, BadgeTone> = {
  in_use: 'success',
  idle: 'inactive',
};
