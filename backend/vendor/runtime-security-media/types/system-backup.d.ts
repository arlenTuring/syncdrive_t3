export declare function backupRunName(trigger: 'manual' | 'auto', at: number): string;
export declare function isBackupRunName(name: string): boolean;
export declare function nextBackupAt(time: string, now: number): number;
export declare function isBackupTime(value: unknown): value is string;
export declare function backupDirProblem(dir: unknown, dataDir: string): string | null;
export declare function backupsToPrune<T extends {
    trigger: string;
    status: string;
    started_at: string | number;
}>(runs: T[], keepCount: number): T[];
export declare function backupSizeEstimate(lastBytes: number | null, databaseBytes: number): number;
