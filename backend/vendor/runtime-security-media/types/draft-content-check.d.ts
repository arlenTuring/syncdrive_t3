export declare const DRAFT_NAME_MAX = 100;
export declare const HEADWAY_MAX_SECONDS = 3600;
type Errors = string[];
export declare function draftNameErrors(name: unknown): Errors;
export declare function timeTemplateBodyErrors(body: unknown): Errors;
export declare function maintenanceTaskBodyErrors(body: unknown): Errors;
export declare function operationShiftBodyErrors(body: unknown): Errors;
export declare function assertDraftContent(errors: Errors): void;
export {};
