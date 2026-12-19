export type BusinessLineKind = 'MAINLINE' | 'TRANSITION' | 'MAINTENANCE';
export declare const TRANSITION_TASK_TYPES: ReadonlySet<string>;
export declare function classifyTask(kind: string | null | undefined, taskType: string | null | undefined): BusinessLineKind | null;
export declare function orderBusinessKind(order: {
    lineKind?: string | null;
    payload?: Record<string, unknown> | null;
}): BusinessLineKind | 'TEST' | null;
export declare function orderBusinessKindSql(o: string): string;
export declare function orderBusinessKindFilterSql(o: string, kinds: ReadonlyArray<BusinessLineKind | 'TEST'>): {
    direct: string | null;
    legacy: string;
};
