export declare const VTMS_VEHICLE_CODES: readonly string[];
export declare const VTMS_VEHICLE_CODE_PATTERN: RegExp;
export declare const VTMS_VEHICLE_CODE_OR_ALL_PATTERN: RegExp;
export declare const REGISTERED_VEHICLE_CODE_PATTERN: RegExp;
export declare const REGISTERED_VEHICLE_CODE_OR_ALL_PATTERN: RegExp;
export declare function nextAvailableVehicleCode(usedCodes: Iterable<string>): string | null;
export declare function normalizeVehicleCode(raw: string): string;
export declare function isLegacyVehicleCode(raw: string): boolean;
