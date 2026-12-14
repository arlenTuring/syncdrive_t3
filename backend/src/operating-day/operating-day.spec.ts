import { isOperatingDay, operatingDayStart } from './operating-day';

describe('營運日檢查（BUG-035）', () => {
  it('真實日期通過', () => {
    expect(isOperatingDay('2026-12-13')).toBe(true);
    expect(isOperatingDay('2028-02-29')).toBe(true);
    expect(operatingDayStart('2026-12-13')).toBe(new Date(2026, 11, 13).getTime());
  });

  it('格式對但不存在的日期不通過，不會進位到別天', () => {
    for (const day of ['2026-13-45', '2026-02-30', '2027-02-29', '2026-00-10', '2026-04-31', '2026-12-00']) {
      expect(isOperatingDay(day)).toBe(false);
      expect(operatingDayStart(day)).toBeNull();
    }
  });

  it('格式不對不通過', () => {
    for (const day of ['2026-1-3', '20261213', '', null, 20261213]) expect(isOperatingDay(day)).toBe(false);
  });
});
