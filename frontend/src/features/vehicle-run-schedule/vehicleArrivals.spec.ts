import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { RunCard } from './runScheduleData';
import { arrivalsOf, columnsFor } from './vehicleArrivals';

const MIN = 60_000;
let seq = 0;
function card(baseKind: RunCard['baseKind'], label: string, from: string | null, to: string | null, start: number, end: number, extra: Partial<RunCard> = {}): RunCard {
  seq += 1;
  return {
    id: `c${seq}`, vehicle: 'PMS01', kind: baseKind, baseKind, tripCode: `T${seq}`, label, badge: null, from, to,
    start: start * MIN, end: end * MIN, planDay: '2026-12-20', rotationRole: null, published: null, state: 'planned', actual: null, flags: [], flag_labels: [], ...extra,
  };
}
const read = (cards: RunCard[]) => arrivalsOf(cards).map((item) => `${item.at / MIN} ${item.place} ${item.lane}${item.cancelled ? ' x' : ''}`);

describe('車輛清單：幾點到哪裡', () => {
  it('載客、調度算抵達；原地暫停、待命不列', () => {
    assert.deepEqual(
      read([
        card('passenger', '上行', 'T3U', 'NWD', 0, 4),
        card('maintenance', '暫停', 'NWD', 'NWD', 4, 5),
        card('passenger', '下行', 'NWD', 'T3D', 5, 9),
        card('movement', '入廠', 'T3D', 'H2', 9, 11),
        card('maintenance', '待命', 'H2', 'H2', 11, 60),
      ]),
      ['4 NWD line', '9 T3D line', '11 H2 dispatch'],
    );
  });

  it('班表一開始就停在原地的暫停不是抵達', () => {
    assert.deepEqual(read([card('maintenance', '暫停', 'E4', 'E4', 0, 2), card('movement', '出場移動', 'E4', 'NWU', 2, 4)]), ['4 NWU dispatch']);
  });

  it('整備算開始；抵達同一分鐘只留整備，晚一點才開始就兩格都有', () => {
    const arrive = card('movement', '整備入廠', 'NWD', 'E1', 0, 2);
    assert.deepEqual(read([arrive, card('maintenance', '充電', 'E1', 'E1', 2, 60)]), ['2 E1 yard']);
    assert.deepEqual(
      read([arrive, card('maintenance', '暫停', 'E1', 'E1', 2, 20), card('maintenance', '充電', 'E1', 'E1', 20, 60)]),
      ['2 E1 dispatch', '20 E1 yard'],
    );
  });

  it('0 秒換格位的出廠、入廠兩張卡只算一次抵達', () => {
    assert.deepEqual(
      read([
        card('maintenance', '充電', 'E2', 'E2', 0, 10),
        card('movement', '整備出廠', 'E2', 'E3', 10, 10),
        card('movement', '整備入廠', 'E2', 'E3', 10, 10),
      ]),
      ['0 E2 yard', '10 E3 dispatch'],
    );
  });

  it('取消的班次留著並標示，不影響後面判斷車在哪裡；沒有起訖的計畫外單也要看得到', () => {
    assert.deepEqual(
      read([
        card('passenger', '上行', 'SWD', 'T3U', 0, 3),
        card('movement', '入廠', 'T3U', 'H1', 3, 5, { flags: ['removed'] }),
        card('movement', '入廠', 'T3U', 'H1', 6, 8),
        card('movement', 'M9', null, null, 9, 12, { flags: ['unplanned'] }),
      ]),
      ['3 T3U line', '5 H1 dispatch x', '8 H1 dispatch', '12 null dispatch'],
    );
  });

  it('欄數跟著最忙的一小時縮放，1 到 6 欄', () => {
    assert.deepEqual([0, 1, 4, 17, 40].map(columnsFor), [1, 1, 2, 6, 6]);
  });
});
