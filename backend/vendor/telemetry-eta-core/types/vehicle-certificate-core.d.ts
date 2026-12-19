export type IssuedClientCertificate = {
    vehicle_code: string;
    certificate: string;
    private_key: string;
    not_before: number;
    not_after: number;
};
export declare function positiveSerialNumber(bytes: Buffer): string;
export declare class IntermediateCaSigner {
    private readonly resolveCertDir;
    private readonly onReload?;
    private readonly onReadError?;
    private cached;
    constructor(resolveCertDir: () => string, onReload?: (() => void) | undefined, onReadError?: ((filePath: string, error: Error) => void) | undefined);
    readCertFile(name: string): string | null;
    rootCertificate(): string | null;
    intermediateCertificate(): string | null;
    private issuer;
    issue(vehicleCode: string, expiresAt: number): IssuedClientCertificate;
}
