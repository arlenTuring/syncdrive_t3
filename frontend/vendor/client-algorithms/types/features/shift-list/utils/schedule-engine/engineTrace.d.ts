export type EngineTraceEvent = {
    stage: string;
} & Record<string, unknown>;
export declare function setEngineTraceSink(next: ((event: EngineTraceEvent) => void) | null): void;
export declare function engineTraceEnabled(): boolean;
export declare function engineTrace(stage: string, data: Record<string, unknown>): void;
