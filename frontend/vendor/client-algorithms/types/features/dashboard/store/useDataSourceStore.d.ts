export type DataSourceType = 'internal' | 'rest' | 'mqtt';
export declare const SQL_BINDING_TYPES: readonly DataSourceType[];
export declare const MQTT_BINDING_TYPES: readonly DataSourceType[];
export type DataSourceBindingKind = 'sql' | 'mqtt';
export declare function getBindingTypes(kind: DataSourceBindingKind): readonly DataSourceType[];
export declare function getDataSourcesForBinding(kind: DataSourceBindingKind): DataSourceConfig[];
export declare function isDataSourceAllowedForBinding(id: string | undefined, kind: DataSourceBindingKind): boolean;
export declare function getDataSourceTypeLabel(type: DataSourceType): string;
export interface DataSourceConfig {
    id: string;
    name: string;
    type: DataSourceType;
    backendUrl: string;
    mqttTopic?: string;
    description: string;
    createdAt: number;
    updatedAt?: number;
}
export declare const DEFAULT_DATASOURCE: DataSourceConfig;
export declare function refreshDataSources(): Promise<DataSourceConfig[]>;
export interface MergeDataSourcesResult {
    remap?: Record<string, string>;
    warnings: string[];
}
export declare function mergeTemplateDataSources(templateSources: DataSourceConfig[], options?: {
    overwriteExisting?: boolean;
}): Promise<MergeDataSourcesResult>;
export declare function getDataSources(): DataSourceConfig[];
export declare function getDataSourceById(id: string): DataSourceConfig | null;
export declare function seedDashboardAll(datasourceId?: string): Promise<{
    ok: boolean;
}>;
export declare function seedDashboardPanels(datasourceId?: string): Promise<{
    ok: boolean;
}>;
export declare function pruneDatasourceQueryCache(now?: number): void;
export declare function clearDatasourceQueryCache(): void;
export declare function clearDatasourceQueryCacheForQuery(datasourceId: string, sqlQuery: string): void;
export declare function clearDatasourceQueryCacheForTags(incomingTags: string[]): void;
export declare function datasourceQueryCacheStats(): {
    cached: number;
    inflight: number;
};
export declare function executeDatasourceQuery(datasourceId: string, sqlQuery: string, timeoutMs?: number): Promise<Record<string, unknown>[]>;
export declare function fetchTables(datasourceId: string): Promise<string[]>;
export declare function fetchTableSchema(datasourceId: string, tableName: string): Promise<{
    column_name: string;
    data_type: string;
}[]>;
export declare function useDataSourceStore(): {
    dataSources: DataSourceConfig[];
    loading: boolean;
    error: string | null;
    legacySources: DataSourceConfig[];
    reload: () => Promise<void>;
    importLegacyDataSources: () => Promise<string[]>;
    addDataSource: (config: Omit<DataSourceConfig, "id" | "createdAt"> & {
        id?: string;
    }) => Promise<DataSourceConfig>;
    updateDataSource: (id: string, patch: Partial<DataSourceConfig>) => Promise<void>;
    deleteDataSource: (id: string) => Promise<void>;
};
