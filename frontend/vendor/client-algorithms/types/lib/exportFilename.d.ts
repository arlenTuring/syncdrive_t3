export declare function exportFilenameTimestamp(date?: Date): string;
export declare function sanitizeExportLabel(label: string, fallback?: string): string;
export declare function buildExportFilename(label: string, opts?: {
    kind?: string;
    ext?: string;
    date?: Date;
}): string;
