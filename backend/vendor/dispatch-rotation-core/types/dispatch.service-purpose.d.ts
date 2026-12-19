export type ServicePurpose = 'operation' | 'maintenance' | 'standby';
export type BlockPurpose = {
    purpose: ServicePurpose;
    servesTaskType: string | null;
    servesBlockId: string | null;
};
export declare function servicePurposeByBlock(body: Record<string, unknown>): Map<string, BlockPurpose>;
