export type SafetyIssue = {
    code: string;
    severity?: string;
    message: string;
    detail?: Record<string, unknown>;
};
export type StoredShiftSafetyResult = {
    publishSafe: boolean;
    missing: string[];
    blockingIssues: SafetyIssue[];
    planFingerprint: string;
    settingsFingerprint: string;
    topologyFingerprint: string;
};
type Topology = {
    nodes: unknown[];
    edges: unknown[];
};
export declare const buildSafetySettingsFingerprint: (args: {
    selectedRoutes: unknown[];
    collisionProtectionSeconds: number | null | undefined;
    sectionCodes?: unknown;
}) => string;
export declare const buildTopologyFingerprint: (topology: Topology | null | undefined) => string;
export declare function runStoredShiftSafetyCheck(body: Record<string, unknown>, topology: Topology | null): StoredShiftSafetyResult;
export declare function describeSafetyFailure(result: StoredShiftSafetyResult): string;
export {};
