import type { OpenDrivePlan } from './types';
export type ParseOpenDriveOptions = {
    sampleStepM?: number;
};
export declare function parseOpenDriveXodr(xml: string, options?: ParseOpenDriveOptions): OpenDrivePlan;
