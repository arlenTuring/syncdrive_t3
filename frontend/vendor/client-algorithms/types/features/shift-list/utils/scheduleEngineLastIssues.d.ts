import type { ShiftScheduleCreateDraft } from '../types/create';
import { type IssueDisplayLayer, type ScheduleAcceptanceSummary } from './scheduleAcceptance';
import { type FeasibilityIssueKind } from './schedule-engine/feasibilityIssueMeta';
import type { FeasibilityIssue, GenerateShiftScheduleResult } from './schedule-engine/types';
export type ScheduleEngineLastIssueItem = {
    index: number;
    severity: 'error' | 'warning';
    code: FeasibilityIssue['code'];
    kind: FeasibilityIssueKind;
    kindLabel: string;
    groupTitle: string;
    tripCode: string;
    message: string;
    guidance: string;
    detail: Record<string, unknown> | null;
    layer: IssueDisplayLayer;
    docAnchor: {
        id: string;
        label: string;
    } | null;
};
export type ScheduleEngineLastIssuesSnapshot = {
    updatedAt: string;
    ok: boolean;
    shiftId: string | null;
    shiftName: string | null;
    templateName: string | null;
    errorCount: number;
    warningCount: number;
    acceptance: ScheduleAcceptanceSummary;
    items: ScheduleEngineLastIssueItem[];
    standaloneHtml: string;
};
export declare function buildScheduleEngineLastIssuesSnapshot(args: {
    draft: ShiftScheduleCreateDraft;
    result: GenerateShiftScheduleResult;
    shiftId?: string;
    updatedAt?: string;
}): ScheduleEngineLastIssuesSnapshot;
export declare function escapeHtml(value: string): string;
export declare function renderLastIssuesStandaloneHtml(snapshot: Omit<ScheduleEngineLastIssuesSnapshot, 'standaloneHtml'> | ScheduleEngineLastIssuesSnapshot): string;
