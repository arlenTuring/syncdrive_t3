// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../i18n';
import { ShellAccountToolbar } from './ShellAccountToolbar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../../access-control/AuthContext', () => ({
  useAuth: () => ({ can: () => false, loading: false, user: null, logout: async () => {} }),
}));

let root: Root | null = null;
let container: HTMLDivElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

describe('頁首通知鈴鐺（deploy.html 雙環境比對 D11-1）', () => {
  it('0 則通知時點鈴鐺也會打開面板，顯示空狀態；再點或按 Esc 關閉', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root!.render(createElement(ShellAccountToolbar, { onOpenSystemFoundation: () => {} })));
    const bell = container.querySelector('button[aria-label="通知 0 則"]') as HTMLButtonElement;
    expect(bell).toBeTruthy();
    expect(bell.getAttribute('aria-expanded')).toBe('false');

    act(() => bell.click());
    const panel = container.querySelector('[role="dialog"][aria-label="通知"]');
    expect(panel?.textContent).toContain('目前沒有通知');
    expect(panel?.textContent).toContain('全部標示已讀');
    expect(bell.getAttribute('aria-expanded')).toBe('true');

    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });
});
