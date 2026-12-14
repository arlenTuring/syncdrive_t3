import { telemetryRangeIssue } from './mqtt.controller';

describe('車輛動態數值範圍（BUG-048）', () => {
  it('電量超出 0～100、速度不合理會回原因', () => {
    expect(telemetryRangeIssue({ energy: { battery_level: 150 } })).toContain('電量');
    expect(telemetryRangeIssue({ kinematics: { velocity: 9999 } })).toContain('速度');
    expect(telemetryRangeIssue({ kinematics: { velocity: 'fast' } })).toContain('速度');
  });
  it('正常值與沒帶的欄位不擋', () => {
    expect(telemetryRangeIssue({ energy: { battery_level: 90 }, kinematics: { velocity: 6.95 } })).toBeNull();
    expect(telemetryRangeIssue({})).toBeNull();
  });
});
