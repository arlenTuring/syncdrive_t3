import type { GeneratedSchedulePlan } from './schedule-engine/types';
import type { MaintenanceSectionCodeBySection, MaintenanceSectionCodeKey } from './maintenanceSectionCode';
import { type CardCodeConflict, type CardCodeIssue, type TransitionCardCodes } from './cardCode';
export type CardCodeCheck = {
    configIssues: CardCodeIssue[];
    conflicts: CardCodeConflict[];
    lines: string[];
};
export declare function checkPlanCardCodes(args: {
    plan: GeneratedSchedulePlan | null | undefined;
    transitionCodes: TransitionCardCodes | null | undefined;
    sectionCodes: MaintenanceSectionCodeBySection | null | undefined;
    sectionEnabled: Partial<Record<MaintenanceSectionCodeKey, boolean>>;
    maintenanceSkipped: boolean;
    routeCodes: ReadonlyArray<string | null | undefined>;
}): CardCodeCheck;
export declare function cardCodeSettingsFingerprint(transitionCodes: TransitionCardCodes | null | undefined): string;
