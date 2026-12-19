import type { PointTopology } from '../../map-editor/types/pointTopology';
import type { GeneratedSchedulePlan } from './schedule-engine/types';
export declare function annotateMoveStops(timelines: GeneratedSchedulePlan['timelines'], topology: PointTopology | null | undefined): void;
