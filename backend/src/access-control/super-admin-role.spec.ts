import { samePermissionSet } from './access.service';

describe('內建最高管理員權限不可修改（BUG-082）', () => {
  it('順序不同、重複不影響；少一項或多一項都算不同', () => {
    expect(samePermissionSet(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(samePermissionSet(['a', 'b'], ['a', 'b', 'b'])).toBe(true);
    expect(samePermissionSet(['a', 'b'], ['a'])).toBe(false);
    expect(samePermissionSet(['a'], ['a', 'c'])).toBe(false);
  });
});
