import type { ChargingSpec } from './dispatch.plan';
export declare function buildChargingLookup(task: {
    id: string;
    body: Record<string, unknown>;
} | null, lookupError?: string | null): (yardSlotId: string) => ChargingSpec;
export declare function maintenancePayloadFields(maintenance: {
    yardSlotId: string;
    taskType: string;
    charging: ChargingSpec | null;
} | null): Record<string, unknown>;
