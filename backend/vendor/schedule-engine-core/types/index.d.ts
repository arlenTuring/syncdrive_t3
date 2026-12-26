export type ScheduleEngineProgress = {
  stage: string;
  fraction: number;
  message: string;
};
export type ShiftScheduleVariant = 'base' | 'alt';
export declare function generateShiftSchedule(input: unknown): Record<string, any>;
export declare function generateShiftScheduleVariant(
  input: unknown,
  variant: ShiftScheduleVariant
): Record<string, any>;
export declare function needsAlternateVariant(baseResult: unknown): boolean;
export declare function selectShiftScheduleVariant(
  baseResult: unknown,
  altResult: unknown | null,
  options?: { altFailure?: string }
): Record<string, any>;
export declare function setScheduleEngineProgressReporter(
  reporter: ((progress: ScheduleEngineProgress) => void) | null
): void;
export declare const modules: Record<string, Record<string, any>>;
export type ControlPointNode = {
  code: string;
  at_m: number;
  not_before?: number;
  after: { order_id: string; past_m: number }[];
};
export type ControlPointTrip = {
  orderId: string;
  vehicleCode: string;
  departAt: number;
  arriveAt: number;
  origin: { id: string } | null;
  destination: { id: string } | null;
  stations: readonly { stationId: string; arriveAt: number | null; departAt: number | null }[];
};
export type ControlPointPlan = { moves: unknown[]; waits: unknown[]; dropped: unknown[] };
export declare function controlPointSignature(areas: unknown, routes: unknown, topology: unknown): string;
export declare function planControlPointOrder(
  trips: readonly ControlPointTrip[],
  topology: unknown,
  issued?: ReadonlyMap<string, readonly ControlPointNode[]>
): ControlPointPlan | null;
export declare function controlPointNodes(
  trips: readonly ControlPointTrip[],
  topology: unknown,
  plan: ControlPointPlan
): Map<string, ControlPointNode[]>;
