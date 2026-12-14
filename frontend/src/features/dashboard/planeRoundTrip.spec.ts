// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { cloneDemoPlane } from './constants/demoPlane';
import { migratePlane } from './utils/migrateDashboardPlane';
import { sameDashboardJson } from './useDashboardEditor';

/** 模擬存進資料庫再讀回：jsonb 丟掉 undefined、重排鍵 */
function roundTrip<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe('版面存回伺服器再讀回，不會被判定成要再升級（避免存檔迴圈）', () => {
  it('內建預設版面升級一次後，讀回再升級內容不變', () => {
    const once = migratePlane(cloneDemoPlane());
    const stored = roundTrip(once);
    const again = migratePlane(stored);
    expect(sameDashboardJson(stored.elements, again.elements)).toBe(true);
  });
});

describe('sameDashboardJson', () => {
  it('值是 undefined 的鍵視為不存在（JSON 會丟掉）', () => {
    expect(sameDashboardJson({ a: 1, b: undefined }, { a: 1 })).toBe(true);
  });
});
