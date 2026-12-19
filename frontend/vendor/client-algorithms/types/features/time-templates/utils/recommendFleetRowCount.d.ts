export type FleetRowRecommend = {
    theoreticalMin: number;
    recommended: number;
    tips: string[];
};
export declare function recommendFleetRowCount(args: {
    cycleSeconds: number;
    headwaySeconds: number;
    intervalDurationSeconds?: number | null;
}): FleetRowRecommend | null;
