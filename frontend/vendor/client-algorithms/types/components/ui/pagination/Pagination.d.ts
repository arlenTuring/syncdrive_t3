type Entry = {
    kind: 'page';
    page: number;
} | {
    kind: 'jump';
    direction: 'back' | 'forward';
};
export declare function paginationEntries(current: number, totalPages: number): Entry[];
export declare function Pagination({ page, total, pageSize, onChange, className, disabled, label, pageSizes, onPageSizeChange, showQuickJump, }: {
    page: number;
    total: number;
    pageSize: number;
    onChange: (page: number) => void;
    className?: string;
    disabled?: boolean;
    label?: string;
    pageSizes?: readonly number[];
    onPageSizeChange?: (pageSize: number, page: number) => void;
    showQuickJump?: boolean;
}): import("react/jsx-runtime").JSX.Element;
export {};
