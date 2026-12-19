export type OperationStatusCode = 'unknown' | 'degraded' | 'no_schedule' | 'dispatch_paused' | 'normal';
export declare const OPERATION_STATUS_LABEL: Record<OperationStatusCode, string>;
export type OperationStatusInput = {
    degradedMode: 'normal' | 'degraded' | 'unknown' | null;
    degradedPlanName: string | null;
    scheduleName: string | null;
    dispatchEnabled: boolean;
};
export type OperationStatusRow = {
    status_code: OperationStatusCode;
    status_label: string;
    detail: string;
    schedule_name: string | null;
    dispatch_enabled: boolean;
    degraded_mode: string | null;
};
export declare function resolveOperationStatus(input: OperationStatusInput): OperationStatusRow;
