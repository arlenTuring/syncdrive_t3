import type { TaskTypeKey } from '../../time-templates/types/editor';
import { type MaintenanceFirstTripOrigin } from './maintenanceFirstTripOrigins';
export declare function isYardTemplateTaskType(taskType: string): boolean;
export declare function rowHasPassengerTemplateAtOrAfter(tasks: ReadonlyArray<{
    rowIndex: number;
    taskType: string;
    startMinute: number;
}>, row: number, atOrAfterMinute: number): boolean;
export declare function resolveContiguousYardBusyUntilMinute(tasks: ReadonlyArray<{
    rowIndex: number;
    taskType: string;
    startMinute: number;
    durationMinutes: number;
}>, row: number, atMinute: number): number | null;
export declare function isStandbyDispatchableForMainline(tasks: ReadonlyArray<{
    rowIndex: number;
    taskType: string;
    startMinute: number;
}>, standby: {
    rowIndex: number;
    startMinute: number;
}): boolean;
export declare function shouldApplyYardExitRotationAlign(args: {
    exitStationId: string | null | undefined;
    templateTasks: ReadonlyArray<{
        rowIndex: number;
        taskType: string;
        startMinute: number;
    }>;
    row: number;
    yardEndMinute: number;
}): boolean;
export type YardPostTaskPolicy = {
    rotationExitStationId: string | null;
    alignRotationToExitStation: boolean;
    allowEntryService: boolean;
    entryServiceExitStationIds: string[];
    exitStationCandidateIds: string[];
};
export declare function resolveYardPostTaskPolicy(args: {
    taskType: TaskTypeKey | string;
    origins: MaintenanceFirstTripOrigin[];
    maintenanceBody: Record<string, unknown> | null | undefined;
}): YardPostTaskPolicy;
export declare function buildYardExitStationOptionsByTaskType(args: {
    origins: MaintenanceFirstTripOrigin[];
    maintenanceBody: Record<string, unknown> | null | undefined;
}): Partial<Record<TaskTypeKey, string[]>>;
export declare function buildYardRotationExitByTaskType(args: {
    origins: MaintenanceFirstTripOrigin[];
    maintenanceBody: Record<string, unknown> | null | undefined;
    purpose?: 'align' | 'validate';
}): Partial<Record<TaskTypeKey, string>>;
