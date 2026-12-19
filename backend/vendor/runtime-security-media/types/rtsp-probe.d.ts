export type ProbeResult = {
    ok: true;
    status: number;
} | {
    ok: false;
    code: 'TIMEOUT' | 'REFUSED' | 'AUTH' | 'NOT_FOUND' | 'PROTOCOL' | 'UNREACHABLE';
    message: string;
};
export declare function probeRtsp(input: {
    host: string;
    port: number;
    tls: boolean;
    url: string;
    username: string | null;
    password: string | null;
}, timeoutMs?: number): Promise<ProbeResult>;
