import type { MaintenanceSectionCodeBySection } from './maintenanceSectionCode';
import type { FeasibilityIssue, GeneratedSchedulePlan, ShiftScheduleStoredOutput } from './schedule-engine/types';
import type { PointTopology } from '../../map-editor/types/pointTopology';
import type { ShiftScheduleSelectedRoute } from '../types/create';
export type SchedulePublishCheckResult = {
    planFingerprint: string;
    settingsFingerprint: string;
    topologyFingerprint: string;
    publishSafe: boolean;
    publishBlockingCount: number;
    publishBlockingByCode: Record<string, number>;
    blockingIssues: FeasibilityIssue[];
};
export type SchedulePublishState = 'unchecked' | 'blocked' | 'ready';
export declare function buildPlanFingerprint(plan: GeneratedSchedulePlan | null | undefined): string;
export declare function buildSafetySettingsFingerprint(args: {
    selectedRoutes: ShiftScheduleSelectedRoute[];
    collisionProtectionSeconds: number | null | undefined;
    sectionCodes?: MaintenanceSectionCodeBySection | null;
}): string;
export declare function buildTopologyFingerprint(topology: PointTopology | null | undefined): string;
export declare function runSchedulePublishCheck(args: {
    plan: GeneratedSchedulePlan;
    selectedRoutes: ShiftScheduleSelectedRoute[];
    collisionProtectionSeconds: number;
    sectionCodes?: MaintenanceSectionCodeBySection | null;
    topology?: PointTopology | null;
}): SchedulePublishCheckResult;
export type SchedulePublishCheckRecord = {
    checkedAt: string;
    planFingerprint: string;
    settingsFingerprint?: string;
    topologyFingerprint?: string;
    publishSafe: boolean;
    publishBlockingCount: number;
    publishBlockingByCode: Record<string, number>;
};
export declare function toPublishCheckRecord(result: SchedulePublishCheckResult, checkedAt: string): SchedulePublishCheckRecord;
export declare function resolveSchedulePublishState(record: SchedulePublishCheckRecord | null | undefined, plan: GeneratedSchedulePlan | null | undefined, current?: {
    settingsFingerprint?: string;
    topologyFingerprint?: string;
}): SchedulePublishState;
export declare function resolveStoredOutputPublishState(output: ShiftScheduleStoredOutput | null | undefined): SchedulePublishState;
export declare const PUBLISH_STATE_LABEL: Record<SchedulePublishState, string>;
