import type { MaintenanceEntrySlackSectionKey } from './resolveMaintenanceEntrySlackSeconds';
export declare const TASK_TYPE_BY_SECTION: Record<MaintenanceEntrySlackSectionKey, string>;
export declare const LONG_YARD_ROTATION_THRESHOLD_SECONDS = 3600;
export type YardAllowanceRow = {
    section: MaintenanceEntrySlackSectionKey;
    sectionLabel: string;
    taskId: string;
    rowIndex: number;
    label: string;
    startMinute: number;
    durationSeconds: number;
    manualSeconds: number;
    allowanceSeconds: number;
    allowanceKind: 'manual' | 'rotation';
    configuredWorkSeconds: number;
    suggestedSeconds: number | null;
    status: 'invalid' | 'clamped' | 'short' | 'ok';
    message: string;
};
type TemplateTask = {
    id: string;
    rowIndex: number;
    taskType: string;
    label?: string;
    startMinute: number;
    durationMinutes: number;
};
export declare function checkYardEntryAllowance(args: {
    templateTasks: ReadonlyArray<TemplateTask>;
    slackSecondsBySection: Record<MaintenanceEntrySlackSectionKey, number>;
    sectionEnabled?: Partial<Record<MaintenanceEntrySlackSectionKey, boolean>>;
    maintenanceBody: Record<string, unknown> | null | undefined;
    lockedRotationSeconds: number | null;
}): YardAllowanceRow[];
export {};
