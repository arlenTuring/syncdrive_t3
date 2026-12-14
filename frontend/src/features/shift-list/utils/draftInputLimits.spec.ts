import { describe, expect, it } from 'vitest';
import { findDuplicateRouteCodes } from './cardCode';
import { isHeadwayValid, HEADWAY_MAX_SECONDS } from '../../time-templates/types/editor';
import { isChargingTriggerNotBelowUpper } from '../../maintenance-tasks/types/create';
import type { MaintenanceTaskChargingDraft } from '../../maintenance-tasks/types/create';

describe('排班草稿畫面擋錯（BUG-040）', () => {
  it('兩條不同路線用同一個代號會被擋；同一條路線放多次不算', () => {
    expect(findDuplicateRouteCodes([
      { routeId: 'r1', routeCode: 'TSB', routeName: '下行' },
      { routeId: 'r2', routeCode: 'tsb', routeName: '上行' },
    ])).toHaveLength(1);
    expect(findDuplicateRouteCodes([
      { routeId: 'r1', routeCode: 'NT' },
      { routeId: 'r1', routeCode: 'NT' },
      { routeId: 'r2', routeCode: 'TN' },
    ])).toEqual([]);
  });

  it('班距 1～3600 秒', () => {
    expect(HEADWAY_MAX_SECONDS).toBe(3600);
    expect(isHeadwayValid(180)).toBe(true);
    expect(isHeadwayValid(999999990)).toBe(false);
    expect(isHeadwayValid(0)).toBe(false);
  });

  it('充電觸發 99％、上限 20％ 會被擋；上限偵測關閉時不比', () => {
    const base = { triggerPercent: '99', upperLimitPercent: '20', upperLimitDetectionEnabled: true } as MaintenanceTaskChargingDraft;
    expect(isChargingTriggerNotBelowUpper(base)).toBe(true);
    expect(isChargingTriggerNotBelowUpper({ ...base, triggerPercent: '35', upperLimitPercent: '100' })).toBe(false);
    expect(isChargingTriggerNotBelowUpper({ ...base, upperLimitDetectionEnabled: false })).toBe(false);
  });
});
