import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LAST_ACCOUNT_KEY, isSessionDataKey, rememberAccount } from './sessionCacheReset';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(key: string) { return this.map.get(key) ?? null; }
  key(index: number) { return [...this.map.keys()][index] ?? null; }
  removeItem(key: string) { this.map.delete(key); }
  setItem(key: string, value: string) { this.map.set(key, value); }
}

describe('登出／換人登入清快取（BUG-084）', () => {
  it('業務資料要清，介面偏好與語系保留', () => {
    assert.equal(isSessionDataKey('syncdrive_dashboard_planes'), true);
    assert.equal(isSessionDataKey('syncdrive-map-draft:map-1'), true);
    assert.equal(isSessionDataKey('syncdrive_vehicle_definitions'), true);
    assert.equal(isSessionDataKey('syncdrive_datasources'), true);
    assert.equal(isSessionDataKey('vtms.uiLocale.override'), false);
    assert.equal(isSessionDataKey('vehicleRunSchedule.hourWidth'), false);
    assert.equal(isSessionDataKey(LAST_ACCOUNT_KEY), false);
  });

  it('同一人再登入不清；換人或來源不明要清', () => {
    const storage = new MemoryStorage();
    assert.equal(rememberAccount('a', storage), true);
    assert.equal(rememberAccount('a', storage), false);
    assert.equal(rememberAccount('b', storage), true);
  });
});
