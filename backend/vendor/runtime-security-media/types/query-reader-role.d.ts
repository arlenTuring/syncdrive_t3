export declare const QUERY_READER_ROLE = "syncdrive_query_reader";
export declare const SENSITIVE_COLUMN: RegExp;
export interface TableColumn {
    table_name: string;
    column_name: string;
}
export interface ReaderGrant {
    table: string;
    columns: string[] | null;
}
export declare function isReaderExcludedTable(table: string): boolean;
export declare function planReaderGrants(columns: TableColumn[]): ReaderGrant[];
export declare function quoteIdent(name: string): string;
export declare function readerGrantStatements(grants: ReaderGrant[]): string[];
