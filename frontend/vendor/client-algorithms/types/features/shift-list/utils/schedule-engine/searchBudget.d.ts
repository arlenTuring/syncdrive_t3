export type SearchBudgetLimits = {
    maxCandidates: number;
    maxEvaluations: number;
    timeLimitMs: number;
};
export declare const DEFAULT_SEARCH_BUDGET_LIMITS: SearchBudgetLimits;
export type SearchBudgetReport = {
    candidates: number;
    evaluations: number;
    elapsedMs: number;
    limits: SearchBudgetLimits;
    exhaustedBy: 'candidates' | 'evaluations' | 'time' | null;
    duplicatesSkipped: number;
};
export declare class SearchBudget {
    readonly limits: SearchBudgetLimits;
    private readonly now;
    private startedAt;
    private candidates;
    private evaluations;
    private duplicates;
    private exhaustedBy;
    readonly memo: Map<string, unknown>;
    constructor(limits?: Partial<SearchBudgetLimits>, now?: () => number);
    private elapsed;
    get exhausted(): boolean;
    tryCandidate(): boolean;
    tryEvaluation(): boolean;
    countEvaluation(): void;
    noteReuse(): void;
    report(): SearchBudgetReport;
}
export declare function planStateKey(timelines: ReadonlyArray<{
    row: number;
    blocks: ReadonlyArray<{
        id: string;
        plannedStartMinute: number;
        plannedEndMinute: number;
        routeInstanceId?: string;
        routeId?: string;
        yardFacilityNodeId?: string;
    }>;
}>): string;
