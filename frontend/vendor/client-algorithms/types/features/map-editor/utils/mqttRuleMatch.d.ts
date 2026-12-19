export type RuleOperator = 'eq' | 'gt' | 'lt';
export declare function readPayloadPath(payload: Record<string, unknown> | undefined, path: string): unknown;
export declare function ruleMatched(operator: RuleOperator, live: string, compareValue: string): boolean;
