import {
  expandStationEtas,
  expandTimetableTrips,
  groupStationEtasIncludingMapAliases,
  parseTimeRangeQuery,
} from './expand-timetable';
import { buildTimetableStationStops } from './build-station-stops';
import { parseClockToSecond, formatSecondToHms } from './clock';

describe('timetable clock', () => {
  it('parses HH:MM:SS', () => {
    expect(parseClockToSecond('00:11:30')).toBe(11 * 60 + 30);
    expect(formatSecondToHms(11 * 60 + 30)).toBe('00:11:30');
  });

  it('defaults full-day range', () => {
    expect(parseTimeRangeQuery({})).toEqual({
      fromSecond: 0,
      toSecond: 24 * 3600,
    });
  });
});

describe('expandTimetableTrips', () => {
  const body = {
    selectedRoutes: [
      {
        routeId: 'st',
        routeName: 'S2W上行 > T3上行',
        routeCode: 'ST',
        cardLabel: '環線 A',
        stationIds: ['s2w', 't3'],
        stationDwells: [
          { stationId: 's2w', stationName: 'S2W', dwellSeconds: 0, dwellRequired: false },
          { stationId: 't3', stationName: 'T3上行', dwellSeconds: 40 },
        ],
        stationLegTravels: [
          {
            fromStationId: 's2w',
            toStationId: 't3',
            avgTravelTimeSeconds: 100,
            minTravelTimeSeconds: 100,
          },
        ],
        minTravelTimeSeconds: 100,
        avgTravelTimeSeconds: 100,
        dwellSlackSeconds: 5,
      },
      {
        routeId: 'tn',
        routeName: 'T3上行 > N2W上行',
        routeCode: 'TN',
        stationIds: ['t3', 'n2w'],
        stationDwells: [
          { stationId: 't3', stationName: 'T3上行', dwellSeconds: 0, dwellRequired: false },
          { stationId: 'n2w', stationName: 'N2W', dwellSeconds: 40 },
        ],
        stationLegTravels: [
          {
            fromStationId: 't3',
            toStationId: 'n2w',
            avgTravelTimeSeconds: 100,
            minTravelTimeSeconds: 100,
          },
        ],
        minTravelTimeSeconds: 100,
        avgTravelTimeSeconds: 100,
        dwellSlackSeconds: 5,
      },
    ],
    scheduleOutput: {
      generatedAt: '2026-08-04T00:00:00.000Z',
      plan: {
        generatedAt: '2026-08-04T00:00:00.000Z',
        scheduleRowCount: 1,
        timelines: [
          {
            row: 1,
            blocks: [
              {
                id: 'b-st',
                timelineRow: 1,
                taskType: 'passenger',
                routeId: 'st',
                routeCode: 'ST',
                routeName: 'S2W上行 > T3上行',
                plannedStartMinute: (7 * 60 + 40) / 60,
                plannedEndMinute: (11 * 60 + 30) / 60,
                source: 'template_bar',
              },
              {
                id: 'b-tn',
                timelineRow: 1,
                taskType: 'passenger',
                routeId: 'tn',
                routeCode: 'TN',
                routeName: 'T3上行 > N2W上行',
                plannedStartMinute: (11 * 60 + 30) / 60,
                plannedEndMinute: (15 * 60 + 10) / 60,
                source: 'template_bar',
              },
            ],
          },
        ],
      },
    },
  };

  it('expands trips with origin depart = card start', () => {
    const trips = expandTimetableTrips({
      body,
      range: parseTimeRangeQuery({}),
    });
    expect(trips).toHaveLength(2);
    expect(trips[0]!.trip_code).toBe('ST0007');
    expect(trips[0]!.card_label).toBe('環線 A');
    expect(trips[0]!.card_start).toBe('00:07:40');
    expect(trips[0]!.stations[0]!.role).toBe('origin');
    expect(trips[0]!.stations[0]!.departure).toBe('00:07:40');
    expect(trips[0]!.stations[0]!.arrival).toBeNull();
    const last = trips[0]!.stations[trips[0]!.stations.length - 1]!;
    expect(last.role).toBe('terminal');
    expect(last.dwell_complete).toBe('00:11:30');
    expect(trips[1]!.stations[0]!.departure).toBe('00:11:30');
  });

  it('暫停卡固定使用暫停標籤', () => {
    const trips = expandTimetableTrips({
      body: {
        scheduleOutput: {
          plan: {
            timelines: [{
              row: 1,
              blocks: [{
                id: 'hold-1',
                timelineRow: 1,
                taskType: 'idle',
                label: '舊文字',
                source: 'hold',
                plannedStartMinute: 10,
                plannedEndMinute: 20,
              }],
            }],
          },
        },
      },
      range: parseTimeRangeQuery({}),
    });
    expect(trips[0]!.card_label).toBe('暫停');
  });

  it('跨過午夜延續到隔天清晨的班次（24:02 起）：全天下單範圍要收得到，只看 00:00–24:00 的範圍收不到', () => {
    const spill = JSON.parse(JSON.stringify(body));
    spill.scheduleOutput.plan.timelines[0].blocks[0].plannedStartMinute = 24 * 60 + 2 + 40 / 60;
    spill.scheduleOutput.plan.timelines[0].blocks[0].plannedEndMinute = 24 * 60 + 5 + 40 / 60;
    const fullDay = expandTimetableTrips({ body: spill, range: { fromSecond: 0, toSecond: 2 * 24 * 3600 } });
    const spilled = fullDay.find((trip) => trip.block_id === 'b-st');
    expect(spilled?.card_start_second).toBe(24 * 3600 + 2 * 60 + 40);
    expect(spilled?.trip_code).toBe('ST0002');
    const dayOnly = expandTimetableTrips({ body: spill, range: parseTimeRangeQuery({}) });
    expect(dayOnly.find((trip) => trip.block_id === 'b-st')).toBeUndefined();
  });

  it('filters by time range on card overlap', () => {
    const trips = expandTimetableTrips({
      body,
      range: parseTimeRangeQuery({ from: '00:12:00', to: '00:16:00' }),
    });
    expect(trips.map((t) => t.trip_code)).toEqual(['TN0011']);
  });

  it('builds station etas filtered by window', () => {
    const etas = expandStationEtas({
      body,
      range: parseTimeRangeQuery({ from: '00:11:00', to: '00:12:00' }),
      stationId: 't3',
    });
    expect(etas.length).toBeGreaterThan(0);
    expect(etas.every((e) => e.station_id === 't3')).toBe(true);
    expect(etas.every((e) => e.vehicle_id === null)).toBe(true);
    expect(etas.every((e) => typeof e.base_dwell_seconds === 'number')).toBe(true);
    expect(etas.every((e) => typeof e.buffer_seconds === 'number')).toBe(true);
    expect(etas.every((e) => typeof e.station_alias === 'string')).toBe(true);
    expect(etas.every((e) => typeof e.non_stop === 'boolean')).toBe(true);
  });

  it('includes servicing / inspection / charging when passengerOnly is false', () => {
    const mixed = {
      selectedRoutes: [],
      scheduleOutput: {
        plan: {
          timelines: [
            {
              row: 1,
              blocks: [
                {
                  id: 'sv1',
                  timelineRow: 1,
                  taskType: 'servicing',
                  label: '保養',
                  plannedStartMinute: 0,
                  plannedEndMinute: 30,
                  source: 'template_bar',
                },
                {
                  id: 'pax1',
                  timelineRow: 1,
                  taskType: 'passenger',
                  routeId: 'st',
                  routeCode: 'ST',
                  plannedStartMinute: 30,
                  plannedEndMinute: 40,
                  source: 'template_bar',
                },
              ],
            },
          ],
        },
      },
    };
    const all = expandTimetableTrips({
      body: mixed,
      range: parseTimeRangeQuery({}),
      passengerOnly: false,
    });
    expect(all.map((t) => t.task_type)).toEqual(['servicing', 'passenger']);
    expect(all[0]!.trip_code.startsWith('SV')).toBe(true);
    expect(all[0]!.label).toBe('保養');
    expect(all[0]!.stations).toEqual([]);

    const paxOnly = expandTimetableTrips({
      body: mixed,
      range: parseTimeRangeQuery({}),
      passengerOnly: true,
    });
    expect(paxOnly.map((t) => t.task_type)).toEqual(['passenger']);
  });
});

describe('groupStationEtasIncludingMapAliases', () => {
  it('includes map docking aliases even when eta count is 0', () => {
    const mapDocument = {
      areas: [
        {
          facilities: [
            {
              id: 'd1',
              type: 'DockingPoint',
              customName: '[備用]N2W上行停靠',
              parameters: { stationId: 'station_1', refFieldXM: 1, refFieldYM: 2 },
            },
            {
              id: 'd2',
              type: 'DockingPoint',
              customName: 'N2W下行出發',
              parameters: { stationId: 'station_2', refFieldXM: 3, refFieldYM: 4 },
            },
            {
              id: 'f1',
              type: 'Platform',
              customName: 'P1',
              parameters: {
                facilityDockingPoint: { xM: 10, yM: 20, alias: 'P1停靠點' },
              },
            },
          ],
        },
      ],
    };
    const groups = groupStationEtasIncludingMapAliases({
      etas: [
        {
          station_id: 'station_2',
          station_alias: 'N2W下行出發',
          station_name: 'N2W下行出發',
          role: 'intermediate',
          eta_arrive: '00:01:00',
          eta_depart: '00:01:30',
          eta_arrive_second: 60,
          eta_depart_second: 90,
          non_stop: false,
          base_dwell_seconds: 30,
          dwell_seconds: 30,
          buffer_seconds: 0,
          trip_code: 'NT0001',
          block_id: 'b1',
          timeline_row: 1,
          route_code: 'NT',
          route_name: 'NT',
          vehicle_id: null,
        },
      ],
      mapDocument,
    });
    const byId = Object.fromEntries(groups.map((g) => [g.station_id, g]));
    expect(byId.station_1?.station_alias).toBe('[備用]N2W上行停靠');
    expect(byId.station_1?.eta_count).toBe(0);
    expect(byId.station_2?.eta_count).toBe(1);
    expect(byId['fdock:f1']?.station_alias).toBe('P1停靠點');
    expect(byId['fdock:f1']?.eta_count).toBe(0);
  });

  it('includes docking points even without coordinates', () => {
    const mapDocument = {
      areas: [
        {
          facilities: [
            {
              id: 'd7',
              type: 'DockingPoint',
              customName: 'S2W上行出發',
              parameters: { stationId: 'station_7', refFieldXM: null, refFieldYM: null },
            },
          ],
        },
      ],
    };
    const groups = groupStationEtasIncludingMapAliases({
      etas: [],
      mapDocument,
    });
    expect(groups).toEqual([
      expect.objectContaining({
        station_id: 'station_7',
        station_alias: 'S2W上行出發',
        eta_count: 0,
      }),
    ]);
  });
});

describe('buildTimetableStationStops', () => {
  it('absorbs trailer into terminal dwell_complete', () => {
    const stops = buildTimetableStationStops(
      {
        id: 'b1',
        timelineRow: 1,
        taskType: 'passenger',
        plannedStartMinute: 0,
        plannedEndMinute: 160 / 60,
        routeId: 'r1',
      },
      {
        routeId: 'r1',
        stationIds: ['a', 'b'],
        stationDwells: [
          { stationId: 'a', stationName: 'A', dwellSeconds: 0, dwellRequired: false },
          { stationId: 'b', stationName: 'B', dwellSeconds: 40 },
        ],
        stationLegTravels: [
          {
            fromStationId: 'a',
            toStationId: 'b',
            avgTravelTimeSeconds: 100,
            minTravelTimeSeconds: 100,
          },
        ],
        minTravelTimeSeconds: 100,
        avgTravelTimeSeconds: 100,
        dwellSlackSeconds: 0,
      },
    );
    expect(stops).toHaveLength(2);
    expect(stops[1]!.departureSecond).toBe(160);
  });
});

describe('靠站緩衝：站點與緩衝分開解析、系統增加量不丟', () => {
  const route = {
    routeId: 'r',
    stationIds: ['a', 'b', 'c'],
    stationDwells: [
      { stationId: 'a', stationName: 'A', dwellSeconds: 0 },
      { stationId: 'b', stationName: 'B', dwellSeconds: 30 },
      { stationId: 'c', stationName: 'C', dwellSeconds: 20 },
    ],
    stationLegTravels: [],
    avgTravelTimeSeconds: 200,
    minTravelTimeSeconds: 160,
    dwellSlackSeconds: 5,
  };
  const base = {
    id: 't', timelineRow: 1, taskType: 'passenger', routeId: 'r',
    plannedStartMinute: 600,
  };

  it('只給單班緩衝、沒覆寫站點：單班緩衝生效', () => {
    const stops = buildTimetableStationStops(
      { ...base, plannedEndMinute: 600 + (200 + 30 + 20 + 24) / 60, dwellSlackSeconds: 12 },
      route,
    );
    expect(stops[1]!.dwellSeconds).toBe(42);
  });

  it('單班明確給 0：是 0，不退回路線設定', () => {
    const stops = buildTimetableStationStops(
      { ...base, plannedEndMinute: 600 + (200 + 50) / 60, dwellSlackSeconds: 0 },
      route,
    );
    expect(stops[1]!.dwellSeconds).toBe(30);
  });

  it('系統增加緩衝會加在每個適用站上', () => {
    const stops = buildTimetableStationStops(
      {
        ...base,
        plannedEndMinute: 600 + (200 + 50 + 10 + 120) / 60,
        dwellSlackAdjustment: { addedSeconds: 60 },
      },
      route,
    );
    expect(stops[1]!.dwellSeconds).toBe(30 + 65);
    expect(stops[0]!.dwellSeconds).toBe(0);
  });

  it('系統增加量指定站序時只加在那一站（換班先出後進：回去的車在終點前一站多停）', () => {
    const stops = buildTimetableStationStops(
      {
        ...base,
        plannedEndMinute: 600 + (200 + 30 + 20 + 10 + 120) / 60,
        dwellSlackAdjustment: { addedSeconds: 120, stationIndex: 1 },
      },
      route,
    );
    expect(stops[1]!.dwellSeconds).toBe(30 + 5 + 120);
    expect(stops[2]!.dwellSeconds).toBeLessThan(20 + 5 + 120);
  });
});

describe('班次時刻查詢的時段參數（BUG-049）', () => {
  it('格式錯誤回 400，不默默改成整天', () => {
    expect(() => parseTimeRangeQuery({ from: 'abc' })).toThrow('from 要是時間');
  });
  it('起點晚於終點照跨夜解讀，不對調', () => {
    expect(parseTimeRangeQuery({ from: '23:00', to: '01:00' })).toEqual({ fromSecond: 23 * 3600, toSecond: 3600, wraps: true });
  });
});
