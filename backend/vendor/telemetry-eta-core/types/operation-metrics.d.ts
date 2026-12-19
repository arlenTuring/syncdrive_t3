export declare const CAPACITY_WINDOW_MINUTES = 60;
export declare const MIN_CAPACITY_HEADWAY_SECONDS = 60;
export declare const DAY_MINUTES: number;
export type RouteInfo = {
    routeId: string;
    routeCode: string | null;
    directionKey: string;
};
export type TemplateSegment = {
    startMinute: number;
    endMinute: number;
    label: string;
    pphpd: number;
    headwaySeconds: number | null;
    attributeId: string | null;
    color: string | null;
};
export type DepartureLead = {
    directionKey: string;
    atSecond: number;
};
export declare function formatClock(minute: number): string;
export declare function routesFromShift(body: Record<string, unknown>): RouteInfo[];
export declare function templateSegments(templateBody: Record<string, unknown> | null): TemplateSegment[];
export declare function segmentAt(segments: TemplateSegment[], minute: number): TemplateSegment | null;
export declare function nextSegment(segments: TemplateSegment[], minute: number): TemplateSegment | null;
export declare function mergeDepartureLeads(segments: Array<{
    routeKey: string;
    atSecond: number;
}>, directionOf: (routeKey: string) => string | null): DepartureLead[];
export declare function pphpdAt(leads: DepartureLead[], atSecond: number, vehicleCapacity: number): number;
export declare function plannedLeadsFromShift(body: Record<string, unknown>, routes: RouteInfo[]): DepartureLead[];
export declare function perVehiclePphpd(body: Record<string, unknown>, vehicleCapacity: number): number;
export declare function formatHeadway(seconds: number | null): string;
export type CapacityDay = {
    dayStart: number;
    segments: TemplateSegment[] | null;
    templateIssue: string | null;
};
export type CapacityTrendRow = {
    ts: number;
    time: string;
    forecast_util: number | null;
    actual_util: number | null;
    segment_id: string | null;
    segment_label: string | null;
    segment_color: string | null;
    is_now: boolean;
    now_ms: number;
    is_anomaly: boolean;
    anomaly_label: string | null;
    data_issue: string | null;
};
export declare function capacitySampleMs(now: number): number;
export declare function buildCapacityTrend(args: {
    now: number;
    days: CapacityDay[];
    pastMinutes: number;
    futureMinutes: number;
    bucketMinutes: number;
    actualAt: (ts: number) => number | null;
    dataIssue: string | null;
    formatTime: (ts: number) => string;
}): CapacityTrendRow[];
