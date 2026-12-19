import { type ParsedTrajectory, type TrajectoryFileV1 } from '../types/trajectoryFile';
export declare function isTrajectoryFileV1(v: unknown): v is TrajectoryFileV1;
export declare function parseTrajectoryFileJson(json: unknown): ParsedTrajectory;
