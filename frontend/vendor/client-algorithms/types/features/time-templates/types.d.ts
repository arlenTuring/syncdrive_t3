export type UsageStatusKey = 'idle' | 'in_use';
export type TimeTemplateListItem = {
    template_id: string;
    name: string;
    usage_status: UsageStatusKey;
    usage_status_label: string;
    created_at: string;
    updated_at: string;
    revision?: string;
};
export type StatusTagStyle = {
    container: string;
    dot: string;
};
export declare const USAGE_TAG_STYLE: Record<UsageStatusKey, StatusTagStyle>;
