import { ntpOffset } from './ntp-probe';

describe('ntpOffset（BUG-008 實際量偏移）', () => {
  it('本機慢 100 ms、來回 20 ms', () => {
    // T1 送出 1000（本機），伺服器 1110 收到、1110 回覆，本機 1020 收到
    expect(ntpOffset(1000, 1110, 1110, 1020)).toEqual({ offsetMs: 100, roundTripMs: 20 });
  });
  it('本機快 50 ms', () => {
    expect(ntpOffset(2000, 1960, 1961, 2012)).toEqual({ offsetMs: -45.5, roundTripMs: 11 });
  });
});
