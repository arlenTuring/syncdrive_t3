// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import { SummaryCards } from './components/SummaryCards';
import { fitPageSizeOptions } from './hooks/useFitPageSize';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../access-control/AuthContext', () => ({ useAuth: () => ({ can: () => true, require: () => true }) }));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function renderCards(dispatchEnabled: boolean | null) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(createElement(SummaryCards, {
    mode: { modeLabel: '正常營運', modeLevel: 'Level 1' },
    stats: { ontimePct: 100, achievementPct: 0, totalCount: 0, completedCount: 0, delayedCount: 0, abnormalCount: 0, cancelledCount: 0 },
    schedule: { scheduleMeta: '當前班表 使用中', statusLabel: '進行中', scheduleName: '高運量班表', reviewerName: 'Jack', periods: [], pending: false, request: null },
    event: null,
    dispatchEnabled,
    onAction: () => {},
  })));
  return container.textContent ?? '';
}

describe('班表部署管理對齊 deploy.html', () => {
  it('調度引擎在跑：顯示當前班表＋進行中＋暫停部署', () => {
    const text = renderCards(true);
    expect(text).toContain('高運量班表');
    expect(text).toContain('進行中');
    expect(text).toContain('暫停部署');
    expect(text).not.toContain('開始部署');
  });

  it('調度引擎暫停：顯示尚未執行任何班表＋開始部署，不再出現「進行中」配「開始部署」（雙環境比對 D01-7）', () => {
    const text = renderCards(false);
    expect(text).toContain('尚未執行任何班表');
    expect(text).toContain('開始部署');
    expect(text).not.toContain('進行中');
  });

  it('引擎狀態還沒拉到：照班表顯示', () => {
    expect(renderCards(null)).toContain('高運量班表');
  });

  it('每頁筆數選項：比塞得下的列數小的常用數字，加上塞得下的列數', () => {
    expect(fitPageSizeOptions(13)).toEqual([5, 10, 13]);
    expect(fitPageSizeOptions(10)).toEqual([5, 10]);
    expect(fitPageSizeOptions(4)).toEqual([4]);
    expect(fitPageSizeOptions(60)).toEqual([5, 10, 20, 50, 60]);
  });
});
