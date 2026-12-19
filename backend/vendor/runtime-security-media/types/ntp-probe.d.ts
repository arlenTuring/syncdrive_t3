export type NtpProbeResult = {
    offsetMs: number;
    roundTripMs: number;
};
export declare function ntpOffset(t1: number, t2: number, t3: number, t4: number): NtpProbeResult;
export declare function probeNtp(host: string, timeoutMs?: number): Promise<NtpProbeResult>;
