export declare const MAINTENANCE_SECTION_KEYS: readonly ["charging", "carWash", "maintenance", "preTrip", "mobile", "maneuver"];
export type MaintenanceSectionKey = (typeof MAINTENANCE_SECTION_KEYS)[number];
export type MaintenanceDistributionSlot = {
    code: string;
    facilityId: string;
    occupied: boolean;
    vehicleCode: string | null;
};
export type MaintenanceDistributionCategory = {
    key: MaintenanceSectionKey;
    label: string;
    code: string;
    occupiedCount: number;
    slots: MaintenanceDistributionSlot[];
};
export type MaintenanceDistribution = {
    shiftId: string | null;
    shiftName: string | null;
    activeCategories: number;
    totalCategories: number;
    headerLine: string;
    categories: MaintenanceDistributionCategory[];
    message: string | null;
};
export declare function buildMaintenanceDistribution(args: {
    shift: {
        shiftId: string;
        shiftName: string;
        body: Record<string, unknown>;
    } | null;
    maintenanceBody: Record<string, unknown> | null;
    facilities: Array<{
        mapCode: string;
        equipmentId: string;
    }>;
    vehicleLocations: Array<{
        vehicleCode: string;
        facilityId: string;
    }>;
    currentTasks: Array<{
        vehicleCode: string;
        taskType: string | null;
        cardLabel?: string | null;
    }>;
    plannedTasks?: Array<{
        vehicleCode: string;
        taskType: string | null;
    }>;
}): MaintenanceDistribution;
export declare function taipeiMinuteOfDay(now?: number): number;
export declare function plannedYardTasksNow(body: Record<string, unknown>, fleetCodes: string[], now?: number): Array<{
    vehicleCode: string;
    taskType: string | null;
}>;
export type VehicleDistributionStatus = 'IN_SERVICE' | 'MAINTENANCE' | 'STANDBY';
export type VehicleDistributionRow = {
    status_code: VehicleDistributionStatus;
    pct: number;
    vehicle_count: number;
    vehicles: Array<{
        vehicle_code: string;
        reason: string;
        dispatchable: boolean;
    }>;
};
export type CurrentVehicleTask = {
    vehicleCode: string;
    orderId: string;
    tripCode: string | null;
    businessKind: string | null;
    taskType: string | null;
    servicePurpose: 'operation' | 'maintenance' | 'standby' | null;
    purposeSource: 'order' | 'shift' | null;
    planBlock?: {
        taskType: string;
        ordersExpected: boolean;
    };
};
export declare function classifyVehicle(task: CurrentVehicleTask | undefined): {
    status: VehicleDistributionStatus;
    reason: string;
};
export declare function buildVehicleDistribution(args: {
    fleetCodes: string[];
    currentTasks: CurrentVehicleTask[];
    offlineCodes?: ReadonlySet<string>;
}): VehicleDistributionRow[];
