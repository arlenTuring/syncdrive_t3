import { useLayoutEffect, useState, type RefObject } from 'react';

/** 量不到列高時（例如只有「沒有資料」那一列）的預設列高 */
const FALLBACK_ROW_PX = 52;

/**
 * 表格容器塞得下幾列（設計稿 deploy.html 的 fitPg）：可用高度扣掉表頭，除以一列的高度。
 * 容器大小改變（視窗縮放、展開載具控制）就重算，表格不會撐出外層捲軸。
 * 容器要有固定的版面高度（flex-1 min-h-0 這類），高度不能由內容決定，不然量到的是自己。
 */
export function useFitPageSize(scrollRef: RefObject<HTMLElement | null>): number {
  const [fit, setFit] = useState(10);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const measure = () => {
      const head = el.querySelector('thead')?.getBoundingClientRect().height ?? 0;
      const row = el.querySelector('tbody tr:not([data-empty])')?.getBoundingClientRect().height || FALLBACK_ROW_PX;
      // clientHeight 不含橫向捲軸；+1 容許小數點誤差，剛好塞滿時不少算一列
      const next = Math.max(1, Math.floor((el.clientHeight - head + 1) / row));
      setFit((prev) => (prev === next ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollRef]);
  return fit;
}

/** 設計稿「N 條/頁」選項：比自動列數小的常用數字，再加上自動列數本身 */
export function fitPageSizeOptions(fit: number): number[] {
  return [...new Set([5, 10, 20, 50].filter((value) => value < fit).concat(fit))].sort((a, b) => a - b);
}

/**
 * 一張自動分頁表格的頁碼與每頁筆數。使用者選過的每頁筆數只要不超過塞得下的列數就沿用，
 * 超過（例如展開載具控制後變矮）就回到塞得下的列數。
 */
export function usePagedRows<T>(rows: readonly T[], fit: number) {
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<number | null>(null);
  const pageSize = chosen != null && chosen <= fit ? chosen : fit;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pageCount);
  return {
    page: current,
    pageSize,
    pageSizes: fitPageSizeOptions(fit),
    pageRows: rows.slice((current - 1) * pageSize, current * pageSize),
    setPage,
    setPageSize: (size: number, nextPage: number) => {
      setChosen(size);
      setPage(nextPage);
    },
    reset: () => setPage(1),
  };
}
