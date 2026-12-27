// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutoApply } from './useAutoApply';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let calls: string[];
function Probe({ typed, picked }: { typed: string; picked: string }) {
  useAutoApply(() => calls.push(`${typed}/${picked}`), typed, picked);
  return null;
}
const show = (typed: string, picked = '') => act(() => root.render(createElement(Probe, { typed, picked })));
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useAutoApply', () => {
  it('一開始不套用；打字停手才套用一次；打了又改回來不套用', () => {
    show('');
    wait(1000);
    expect(calls).toEqual([]);
    show('車');
    wait(200);
    show('車輛');
    wait(399);
    expect(calls).toEqual([]);
    wait(1);
    expect(calls).toEqual(['車輛/']);
    show('車輛x');
    show('車輛');
    wait(1000);
    expect(calls).toHaveLength(1);
  });

  it('下拉一變就連同打到一半的文字一起套用，之後不重複套用', () => {
    show('', 'a');
    show('車', 'a');
    show('車', 'b');
    wait(0);
    expect(calls).toEqual(['車/b']);
    wait(1000);
    expect(calls).toHaveLength(1);
  });

  it('輸入法組字中不套用，組完才套用', () => {
    show('');
    act(() => { document.dispatchEvent(new Event('compositionstart')); });
    show('ㄔ');
    wait(1000);
    expect(calls).toEqual([]);
    show('車');
    act(() => { document.dispatchEvent(new Event('compositionend')); });
    wait(400);
    expect(calls).toEqual(['車/']);
  });
});
