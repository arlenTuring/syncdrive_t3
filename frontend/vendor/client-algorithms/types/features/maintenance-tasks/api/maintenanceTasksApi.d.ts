import type { MaintenanceTaskListItem, UsageStatusKey } from '../types';
export declare function resolveMaintenanceTasksBackendUrl(): string;
export type MaintenanceTaskListQuery = {
    keyword?: string;
    usage_status?: UsageStatusKey | 'all';
    page?: number;
    page_size?: number;
};
export type MaintenanceTaskListResponse = {
    items: MaintenanceTaskListItem[];
    total: number;
    page: number;
    page_size: number;
};
export type MaintenanceTaskDetail = {
    task_id: string;
    name: string;
    usage_status: UsageStatusKey;
    body: Record<string, unknown>;
    created_at: string;
    updated_at: string;
    revision?: string;
};
export declare function fetchMaintenanceTaskList(query: MaintenanceTaskListQuery, backendUrl?: string): Promise<MaintenanceTaskListResponse>;
export declare function fetchMaintenanceTaskDetail(taskId: string, backendUrl?: string): Promise<MaintenanceTaskDetail>;
export declare function createMaintenanceTaskDraft(payload: {
    name: string;
    body: Record<string, unknown>;
}, backendUrl?: string): Promise<MaintenanceTaskListItem>;
export declare function updateMaintenanceTaskDraft(taskId: string, payload: {
    name: string;
    body: Record<string, unknown>;
    expected_revision?: string;
}, backendUrl?: string): Promise<MaintenanceTaskListItem>;
export declare function deleteMaintenanceTask(taskId: string, backendUrl?: string): Promise<void>;
export declare function checkMaintenanceTaskNameUnique(name: string, excludeTaskId?: string, backendUrl?: string): Promise<boolean>;
