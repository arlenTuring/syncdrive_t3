import type { PlannedDispatch } from './dispatch.plan';
export type RotationOverlay = {
    effectiveDay: string;
    operatingDay: string;
    outgoing: string;
    incoming: string;
    handoverAt: number | null;
    shunts: PlannedDispatch[];
    cancelledOrderIds: string[];
};
export declare function handoverDoneAt(changes: ReadonlyArray<{
    kind: string;
    at: number;
    durationMs?: number;
}> | null | undefined): number | null;
export declare function fleetAfterRotations(fleet: readonly string[], overlays: readonly RotationOverlay[], day: string, at?: number): string[];
export declare function assignByHandover(planned: readonly PlannedDispatch[], fleet: readonly string[], overlays: readonly RotationOverlay[], day: string, vehicleForRow: (row: number, fleet: readonly string[]) => string | null): PlannedDispatch[];
export declare function applyRotationOverlay(planned: readonly PlannedDispatch[], overlays: readonly RotationOverlay[], day: string): PlannedDispatch[];
