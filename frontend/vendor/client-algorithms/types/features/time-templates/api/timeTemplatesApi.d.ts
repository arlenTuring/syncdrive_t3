import type { TimeTemplateListItem } from '../types';
export declare function resolveTimeTemplatesBackendUrl(): string;
export type TimeTemplateListQuery = {
    keyword?: string;
    page?: number;
    page_size?: number;
};
export type TimeTemplateListResponse = {
    items: TimeTemplateListItem[];
    total: number;
    page: number;
    page_size: number;
};
export declare function fetchTimeTemplateList(query: TimeTemplateListQuery, backendUrl?: string): Promise<TimeTemplateListResponse>;
export type TimeTemplateDetail = {
    template_id: string;
    name: string;
    usage_status: string;
    body: Record<string, unknown>;
    created_at: string;
    updated_at: string;
    revision?: string;
};
export declare function fetchTimeTemplateDetail(templateId: string, backendUrl?: string): Promise<TimeTemplateDetail>;
export declare function createTimeTemplateDraft(payload: {
    name: string;
    body: Record<string, unknown>;
}, backendUrl?: string): Promise<TimeTemplateListItem>;
export declare function updateTimeTemplateDraft(templateId: string, payload: {
    name: string;
    body: Record<string, unknown>;
    expected_revision?: string;
}, backendUrl?: string): Promise<TimeTemplateListItem>;
export declare function deleteTimeTemplate(templateId: string, backendUrl?: string): Promise<void>;
export declare function duplicateTimeTemplateDraft(templateId: string, backendUrl?: string): Promise<TimeTemplateListItem>;
export declare function exportTimeTemplates(ids: string[], backendUrl?: string): Promise<unknown[]>;
export declare function downloadTimeTemplatesJson(data: unknown[], filename?: string): void;
