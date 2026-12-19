export declare const WORK_YARD_TASK_TYPES: ReadonlySet<string>;
export declare function isWorkYardTaskType(taskType: string): boolean;
export declare function configuredYardWorkSeconds(taskType: string, maintenanceBody: Record<string, unknown> | null | undefined): number;
export declare function minimumYardWorkSeconds(taskType: string, maintenanceBody: Record<string, unknown> | null | undefined): number;
export declare function nonZeroYardWorkSeconds(): number;
