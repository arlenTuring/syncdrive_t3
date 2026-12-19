declare var PUBLISH_BLOCKING_CODES: Set<string>;
declare function buildPlanFingerprint(plan: any): string;
declare function buildSafetySettingsFingerprint(args: any): string;
declare function buildTopologyFingerprint(topology: any): string;
declare function runSchedulePublishCheck(args: any): {
    planFingerprint: string;
    settingsFingerprint: string;
    topologyFingerprint: string;
    publishSafe: boolean;
    publishBlockingCount: number;
    publishBlockingByCode: {};
    blockingIssues: never[];
};
declare function resolveSchedulePublishState(record: any, plan: any, current: any): "unchecked" | "ready" | "blocked";
export { PUBLISH_BLOCKING_CODES, buildPlanFingerprint, buildSafetySettingsFingerprint, buildTopologyFingerprint, resolveSchedulePublishState, runSchedulePublishCheck };
