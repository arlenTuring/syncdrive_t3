import type { BadgeTone } from '../../components/ui';
export type UsageStatusKey = 'idle' | 'in_use';
export type MaintenanceTaskListItem = {
    task_id: string;
    name: string;
    usage_status: UsageStatusKey;
    usage_status_label: string;
    created_at: string;
    updated_at: string;
    revision?: string;
};
export declare const USAGE_STATUS_OPTIONS: Array<{
    value: UsageStatusKey | 'all';
    readonly label: string;
}>;
export declare const USAGE_TAG_TONE: Record<UsageStatusKey, BadgeTone>;
