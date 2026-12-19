import type { FeasibilityIssue, FeasibilityViolationCode } from './types';
export type FeasibilityIssueKind = 'policy' | 'limit' | 'actionable';
export type FeasibilityIssueMeta = {
    kind: FeasibilityIssueKind;
    guidance: string;
    kindLabel: string;
    groupTitle: string;
    docAnchor: {
        id: string;
        label: string;
    } | null;
};
export declare const ALL_FEASIBILITY_VIOLATION_CODES: FeasibilityViolationCode[];
export declare function resolveFeasibilityIssueKind(code: FeasibilityViolationCode): FeasibilityIssueKind;
export declare function resolveFeasibilityIssueMeta(issue: Pick<FeasibilityIssue, 'code' | 'kind' | 'guidance'>): FeasibilityIssueMeta;
export declare function enrichFeasibilityIssue(issue: FeasibilityIssue): FeasibilityIssue;
export declare function pushIssue(bucket: FeasibilityIssue[], issue: FeasibilityIssue): void;
