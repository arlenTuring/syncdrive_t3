import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CardLane, RunCard } from './runScheduleData';
import { timetableXlsx } from './timetableXlsx';
import { hourGrid, type Arrival } from './vehicleArrivals';

const MIN = 60_000;
const arrival = (vehicle: string, minute: number, place: string, lane: CardLane = 'line', cancelled = false): Arrival => ({
  card: { id: `${vehicle}-${minute}`, vehicle, flags: [] } as unknown as RunCard, at: minute * MIN, lane, place, cancelled,
});
const build = (arrivals: Arrival[], vehicles: string[]) => new TextDecoder().decode(timetableXlsx({
  grid: hourGrid(vehicles, arrivals, 0, 120 * MIN),
  hours: ['00', '01'],
  vehicleHeader: '車號',
  minuteOf: (ms) => String((ms / MIN) % 60).padStart(2, '0'),
}));

describe('班表下載', () => {
  it('每個班次一格；小時標題橫向合併、車號直向合併', () => {
    // 第一小時 7 班：排 3 欄、3 列；PMS02 只有 1 班，不合併車號
    const xml = build([...[0, 5, 10, 15, 20, 25, 30].map((m) => arrival('PMS01', m, 'T3D')), arrival('PMS02', 61, 'A&B', 'yard')], ['PMS01', 'PMS02']);
    assert.deepEqual([...xml.matchAll(/mergeCell ref="([^"]+)"/g)].map((m) => m[1]), ['B1:D1', 'E1:G1', 'A2:A4']);
    assert.match(xml, /<c r="B4"[^>]*><is><r>.*?30\n<\/t><\/r><r>.*?T3D<\/t>/);
    assert.match(xml, /<c r="E5"[^>]*><is>.*?01\n.*?A&amp;B<\/t>/);
  });

  it('一小時最多一班時不產生只有一格的合併（Excel 會說檔案損壞）', () => {
    assert.doesNotMatch(build([arrival('PMS01', 3, 'H3', 'dispatch', true)], ['PMS01']), /mergeCell/);
  });
});
