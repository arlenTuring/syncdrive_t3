import { draftNameErrors, maintenanceTaskBodyErrors, operationShiftBodyErrors, timeTemplateBodyErrors } from './draft-content-check';

describe('排班草稿內容基本檢查（BUG-040）', () => {
  it('沒填的欄位不擋（草稿可以編到一半）', () => {
    expect(timeTemplateBodyErrors({ attributes: [{ name: '尖峰', headwaySeconds: null }], intervals: [{ startTime: '', endTime: '' }] })).toEqual([]);
    expect(maintenanceTaskBodyErrors({ charging: { triggerPercent: '', upperLimitPercent: '' } })).toEqual([]);
    expect(operationShiftBodyErrors({ minimumRecoveryTimeSeconds: null })).toEqual([]);
  });

  it('原測項的錯誤值都擋下', () => {
    expect(draftNameErrors('名'.repeat(600))).toHaveLength(1);
    expect(timeTemplateBodyErrors({ attributes: [{ name: '尖峰', headwaySeconds: 999999990 }] })).toHaveLength(1);
    expect(timeTemplateBodyErrors({ intervals: [{ startTime: '25:99', endTime: '24:00' }] })).toHaveLength(1);
    expect(maintenanceTaskBodyErrors({ charging: { triggerPercent: 150, upperLimitPercent: 100 } })).toHaveLength(1);
    // 觸發高於上限由畫面擋（輸入中會經過 1、10），後端照存
    expect(maintenanceTaskBodyErrors({ charging: { triggerPercent: '99', upperLimitPercent: '20' } })).toEqual([]);
  });

  it('合理值照存：字串數字、HH:mm:ss、24:00 結束', () => {
    expect(timeTemplateBodyErrors({ attributes: [{ headwaySeconds: 180 }], intervals: [{ startTime: '11:38:20', endTime: '24:00' }] })).toEqual([]);
    expect(maintenanceTaskBodyErrors({ charging: { triggerPercent: '35', upperLimitPercent: '100' } })).toEqual([]);
  });
});
