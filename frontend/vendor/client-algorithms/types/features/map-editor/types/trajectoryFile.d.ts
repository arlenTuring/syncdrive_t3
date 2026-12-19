export declare const TRAJECTORY_FILE_SCHEMA_VERSION = 1;
export type TrajectoryPointEntry = {
    tMs: number;
    positionMeters: {
        x: number;
        y: number;
    };
};
export type TrajectoryFileV1 = {
    trajectorySchemaVersion: typeof TRAJECTORY_FILE_SCHEMA_VERSION;
    trajectoryId: string;
    displayName: string;
    mapId?: string;
    vehicleId?: string;
    description?: string;
    points: TrajectoryPointEntry[];
};
export type ParsedTrajectory = {
    trajectoryId: string;
    displayName: string;
    mapId: string | null;
    vehicleId: string | null;
    points: TrajectoryPointEntry[];
};
