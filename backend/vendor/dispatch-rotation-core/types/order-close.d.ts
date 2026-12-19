export declare const UNSTARTED_EXPIRE_GRACE_MS: number;
export declare const EXPIRED_UNSTARTED_REASON = "expired_unstarted";
export declare function isUnstartedExpired(plannedEnd: unknown, operatingNow: number): boolean;
export type CloseKind = 'rotation' | 'expired' | 'cancelled';
export type CancelSource = 'rotation';
export declare const CLOSE_LABELS: Record<CloseKind, string>;
export declare function closeKind(payload: unknown): CloseKind | null;
export declare function closeKindOf(closedReason: unknown, cancelSource: unknown): CloseKind;
