import { type TimeSlotAttribute, type TimeSlotInterval } from '../../time-templates/types/editor';
import type { ShiftScheduleSelectedRoute, ShiftScheduleServiceDirectionTag } from '../types/create';
import type { GeneratedScheduleBlock, GeneratedSchedulePlan } from './schedule-engine/types';
export declare const CAPACITY_DAY_MINUTES: number;
export type ServiceDirection = 'up' | 'down';
export type CapacityTrendViewMode = 'serviceDirection' | 'route';
export type CapacityTrendViewModeLegacyGroup = 'group';
export type CapacityRouteStream = {
    streamKey: string;
    kind: CapacityTrendViewMode;
    routeId: string | null;
    groupId: string | null;
    serviceDirectionId: string | null;
    label: string;
    color: string;
    departureCount: number;
};
export type CapacityTrendSample = {
    minute: number;
    pphpd: number;
    activeVehicleCount: number;
    headwaySeconds: number | null;
    activeStreamCount: number;
    pphpdByStream: Record<string, number>;
    headwayByStream: Record<string, number>;
};
export type CapacityTrendSeries = {
    vehicleCapacity: number;
    samples: CapacityTrendSample[];
    streams: CapacityRouteStream[];
    maxPphpd: number;
    departureCount: number;
    passengerBlockCount: number;
};
export declare const MIN_CAPACITY_HEADWAY_SECONDS = 60;
export declare const CAPACITY_TREND_BUCKET_MINUTES = 10;
export declare const CAPACITY_TREND_SMOOTH_HALF_WIDTH = 1;
export declare const CAPACITY_ROLLING_WINDOW_MINUTES = 60;
export declare function resolveCapacityStreamKey(block: GeneratedScheduleBlock): string | null;
export declare function resolveCapacityGroupStreamKey(block: GeneratedScheduleBlock, routeById: Map<string, ShiftScheduleSelectedRoute>): string | null;
export declare function resolveCapacityServiceDirectionStreamKey(routeKey: string, routeById: Map<string, ShiftScheduleSelectedRoute>): string;
export declare function resolveRollingWindowCapacity(args: {
    leadSeconds: number[];
    sampleSecond: number;
    vehicleCapacity: number;
    windowSeconds: number;
}): {
    pphpd: number;
    headwaySeconds: number;
} | null;
export declare function bucketCapacitySamples(samples: CapacityTrendSample[], bucketMinutes: number, streamKeys: string[]): CapacityTrendSample[];
export declare function syncHeadwaysWithPphpd(samples: CapacityTrendSample[], vehicleCapacity: number, streamKeys: string[]): CapacityTrendSample[];
export declare function smoothCapacityTrendSamples(samples: CapacityTrendSample[], vehicleCapacity: number, streamKeys: string[], halfWidth?: number): CapacityTrendSample[];
export declare function buildCapacityTrendFromPlan(args: {
    plan: GeneratedSchedulePlan | null | undefined;
    vehicleCapacity: number;
    selectedRoutes?: ShiftScheduleSelectedRoute[];
    serviceDirectionTags?: ShiftScheduleServiceDirectionTag[];
    viewMode?: CapacityTrendViewMode | 'group';
    sampleStepMinutes?: number;
}): CapacityTrendSeries;
export type CapacityPeriodBand = {
    attributeId: string;
    name: string;
    color: string;
    startMinute: number;
    endMinute: number;
    headwaySeconds: number | null;
    capacityPphpd: number;
};
export declare function buildCapacityPeriodBands(intervals: TimeSlotInterval[], attributes: TimeSlotAttribute[]): CapacityPeriodBand[];
export declare function resolveCapacityPeriodAtMinute(bands: CapacityPeriodBand[], minute: number): CapacityPeriodBand | null;
export declare function resolveCapacityAxisMax(actualMaxPphpd: number, attributes: TimeSlotAttribute[]): number;
export declare function formatMinuteAsHm(minute: number): string;
export declare function formatRouteStreamHeadwayTooltip(headwayByStream: Record<string, number>, streams: CapacityRouteStream[]): string | null;
export declare function formatDirectionalHeadwayTooltip(headwayByDirection: Partial<Record<ServiceDirection, number>>): string | null;
export declare function formatCapacityGapHint(args: {
    actualPphpd: number;
    targetPphpd: number | null | undefined;
    actualHeadwaySeconds: number | null | undefined;
    targetHeadwaySeconds: number | null | undefined;
}): string | null;
