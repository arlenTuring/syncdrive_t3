export declare function videoMasterKey(): Buffer;
export declare function encryptSecret(plain: string): string;
export declare function decryptSecret(token: string | null | undefined): string | null;
export type VideoToken = {
    kind: 'live' | 'test' | 'playback' | 'export';
    sub: string;
    sid: string;
    uid: string;
    exp: number;
    [key: string]: unknown;
};
export declare function signToken(payload: VideoToken): string;
export declare function verifyToken(token: string, kind: VideoToken['kind'], now?: number): VideoToken | null;
export declare function safeEqual(a: string, b: string): boolean;
