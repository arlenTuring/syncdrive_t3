export type ClockSegment = {
    realStart: number;
    opStart: number;
    rate: number;
    paused: boolean;
};
export type ClockState = {
    mode: 'realtime' | 'replay';
    runId: string | null;
    operatingDay: string | null;
    segments: ClockSegment[];
    heartbeatAt: number | null;
    lagMs: number;
    ended: boolean;
};
export declare const CLOCK_STALE_AFTER_MS = 15000;
export declare const MAX_CLOCK_RATE = 180;
export declare const REALTIME_CLOCK: ClockState;
export declare function isClockStale(state: ClockState, realNow: number): boolean;
export declare function operatingTimeAt(state: ClockState, realTs: number, realNow?: number): number;
export type ClockUpdate = {
    mode: 'realtime' | 'replay';
    runId?: string | null;
    operatingDay?: string | null;
    operatingNow?: number;
    rate?: number;
    paused?: boolean;
    ended?: boolean;
    lagMs?: number;
};
export declare function applyClockUpdate(state: ClockState, update: ClockUpdate, realNow: number): ClockState;
export declare function describeClock(state: ClockState, realNow: number): {
    mode: "realtime" | "replay";
    run_id: string | null;
    operating_day: string;
    operating_now: number;
    real_now: number;
    rate: number;
    paused: boolean;
    ended: boolean;
    stale: boolean;
    lag_ms: number;
    heartbeat_at: number | null;
};
