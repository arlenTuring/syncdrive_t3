import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { emptyPointTopology } from '../../map-editor/types/pointTopology';
import type { PointTopology } from '../../map-editor/types/pointTopology';
import { insertMaintenanceTransferCards } from './insertMaintenanceTransferCards';
import { collectFacilityOccupancies } from './stationBerthOccupancy';
import { fillYardHoldGaps } from './fillYardHoldGaps';
import type { GeneratedSchedulePlan } from './schedule-engine/types';

function edge(from: string, to: string, seconds: number) {
  return {
    id: `e:${from}->${to}`,
    fromNodeId: from,
    toNodeId: to,
    minTravelTimeSeconds: seconds,
    avgTravelTimeSeconds: seconds,
    distanceMeters: null,
  };
}

/**
 * 數某一種移動卡的張數。
 * 班表是日循環的（當日最後一段的下一段＝隔天第一段），所以只有「一段載客＋
 * 一段整備」這種極簡 fixture 也會同時產生入廠卡與出廠卡——測某一段規則時
 * 要數那一種卡，不能數總數，否則會被另一種卡的存在干擾。
 */
function countCards(
  timelines: GeneratedSchedulePlan['timelines'],
  source: 'yard_entry_move' | 'yard_exit_move',
): number {
  return timelines.reduce(
    (sum, t) => sum + t.blocks.filter((b) => b.source === source).length,
    0,
  );
}

const SECTION_CODES = {
  charging: 'E',
  carWash: 'W',
  maintenance: 'M',
  preTrip: 'P',
  mobile: 'H',
};

describe('insertMaintenanceTransferCards（入廠 MI／出廠 MO／整備間轉場，共用一個模組）', () => {
  describe('入廠（MI）：只在串首補，開始提前、結束不動', () => {
    /** N2W ──60s──> M1（快）／M2（慢 120s）；M 系是保養設施 */
    function topology(): PointTopology {
      return {
        ...emptyPointTopology(),
        nodes: [
          {
            id: 'n-n2w',
            kind: 'docking',
            label: 'N2W',
            stationId: 'station_n2w',
            x: 0,
            y: 0,
            color: '#111111',
          },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#222222' },
          { id: 'M2', kind: 'facility', label: 'M2', x: 0, y: 0, color: '#222222' },
        ],
        edges: [edge('n-n2w', 'M1', 60), edge('n-n2w', 'M2', 120)],
      };
    }

    const ROUTES = [
      {
        routeId: 'ab',
        routeCode: 'AB',
        routeName: 'A>N2W',
        stationIds: ['station_a', 'station_n2w'],
        stationDwells: [],
        minTravelTimeSeconds: 300,
        avgTravelTimeSeconds: 300,
        dwellSlackSeconds: 0,
        switchBufferAfterSeconds: 0,
      },
    ] as never as Parameters<typeof insertMaintenanceTransferCards>[0]['selectedRoutes'];

    const BODY = {
      maintenance: {
        stepEnabled: true,
        equipmentRows: [{ id: 'r1', mapCode: 'M1' }, { id: 'r2', mapCode: 'M2' }],
      },
    };

    /** 正線 09:00–09:30，保養 yardStart–11:00 */
    function plan(args: {
      yardStartMinute: number;
      row?: number;
      extraYardAfter?: boolean;
    }): GeneratedSchedulePlan {
      const row = args.row ?? 1;
      const blocks: unknown[] = [
        {
          id: `pax-${row}`,
          timelineRow: row,
          taskType: 'passenger',
          label: 'AB',
          routeId: 'ab',
          anchorStartMinute: 9 * 60,
          plannedStartMinute: 9 * 60,
          plannedEndMinute: 9 * 60 + 30,
          travelSeconds: 300,
          dwellSeconds: 0,
          source: 'template_bar',
        },
        {
          id: `yard-${row}`,
          timelineRow: row,
          taskType: 'servicing',
          label: '保養',
          anchorStartMinute: args.yardStartMinute,
          plannedStartMinute: args.yardStartMinute,
          plannedEndMinute: 11 * 60,
          travelSeconds: 0,
          dwellSeconds: 0,
          source: 'template_bar',
        },
      ];
      if (args.extraYardAfter) {
        blocks.push({
          id: `yard2-${row}`,
          timelineRow: row,
          taskType: 'charging',
          label: '充電',
          anchorStartMinute: 11 * 60,
          plannedStartMinute: 11 * 60,
          plannedEndMinute: 12 * 60,
          travelSeconds: 0,
          dwellSeconds: 0,
          source: 'template_bar',
        });
      }
      return { timelines: [{ row, blocks }] } as never as GeneratedSchedulePlan;
    }

    function run(p: GeneratedSchedulePlan, body: unknown = BODY, topo: PointTopology = topology()) {
      return insertMaintenanceTransferCards({
        timelines: p.timelines,
        topology: topo,
        maintenanceBody: body as Record<string, unknown>,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
      });
    }

    it('提早到是等待：保養照原訂 10:00 開始，格位從 09:31 抵達就算佔用（白皮書 YARD-07）', () => {
      // 正線 09:30 結束，保養原訂 10:00–11:00，M1 要 60 秒 → 09:31 就到得了
      const p = plan({ yardStartMinute: 10 * 60 });
      const result = run(p);

      assert.equal(result.inserted, 1);
      assert.equal(result.yardHeadExtended, 0, '作業類整備不提前開工');

      const blocks = p.timelines[0]!.blocks;
      const card = blocks.find((b) => b.source === 'yard_entry_move')!;
      assert.equal(card.yardExitSectionLabel, '保養', '沒有固定的 MI 標籤，代號跟著來源 taskType 動態算');
      assert.equal(card.plannedStartMinute, 9 * 60 + 30);
      assert.equal(card.plannedEndMinute, 9 * 60 + 31);

      const yard = blocks.find((b) => b.id === 'yard-1')!;
      assert.equal(yard.plannedStartMinute, 10 * 60, '整備照原訂時刻開始，不因提早到而提早開工');
      assert.equal(yard.plannedEndMinute, 11 * 60, '整備結束時刻必須不動');

      // 等待也佔格位：佔用從抵達算起；補卡後看得到一張「等待」卡
      const occupancy = collectFacilityOccupancies(p.timelines).find((item) => item.blockIds.includes('yard-1'))!;
      assert.equal(occupancy.startMinute, 9 * 60 + 31, '格位從抵達就被佔住');
      fillYardHoldGaps({ timelines: p.timelines });
      const wait = p.timelines[0]!.blocks.find((b) => b.source === 'hold' && b.label.includes('等待'))!;
      assert.ok(wait, '抵達到開始之間要有一張等待卡');
      assert.equal(wait.plannedStartMinute, 9 * 60 + 31);
      assert.equal(wait.plannedEndMinute, 10 * 60);
      assert.equal(wait.yardFacilityNodeId, yard.yardFacilityNodeId);
    });

    it('沒有提前空間時，整備開始跟著實際進廠時刻往後（結束時刻仍然不動）', () => {
      // 車 09:30 跑完正線、整備也是 09:30 開始，中間一秒空檔都沒有。
      // 原本這種情形直接不插卡——但整備開始晚個一分鐘對一段 90 分鐘的工作
      // 根本不算什麼，車卻因此完全沒有進廠的路徑可言。
      // （這不是 §6 的整備讓渡——那是正線來要時間；這裡只是車進不去而已。）
      const p = plan({ yardStartMinute: 9 * 60 + 30 });
      const result = run(p);
      assert.equal(result.inserted, 1);
      const card = p.timelines[0]!.blocks.find((b) => b.source === 'yard_entry_move')!;
      assert.equal(card.plannedStartMinute, 9 * 60 + 30, '車一空出來就走');
      assert.equal(card.plannedEndMinute, 9 * 60 + 31, 'M1 走 60 秒');

      const yard = p.timelines[0]!.blocks.find((b) => b.id === 'yard-1')!;
      assert.equal(yard.plannedStartMinute, 9 * 60 + 31, '整備開始被推遲到抵達那一刻');
      assert.equal(yard.plannedEndMinute, 11 * 60, '結束時刻仍然不動——被壓掉的是工作時間');
      assert.equal(result.laterTaskCompressed, 1, '被推遲要計數，不能悄悄壓縮');
    });

    it('晚進廠有上限：不會為了排出卡片把整備的工作時間吃光', () => {
      // 保養只有 5 分鐘（09:30–09:35），車也是 09:30 才空出來。
      // 晚進廠上限（幾倍碰撞保護時間）與「至少留 60 秒工作時間」兩道限制，
      // 讓整備開始最多推到 09:31，不會被推到接近結束。
      const p = plan({ yardStartMinute: 9 * 60 + 30 });
      p.timelines[0]!.blocks.find((b) => b.id === 'yard-1')!.plannedEndMinute = 9 * 60 + 35;
      run(p);
      const yard = p.timelines[0]!.blocks.find((b) => b.id === 'yard-1')!;
      assert.ok(
        yard.plannedEndMinute - yard.plannedStartMinute >= 1,
        `晚進廠後至少要留 1 分鐘工作時間，實際 ${yard.plannedEndMinute - yard.plannedStartMinute} 分`,
      );
      assert.equal(yard.plannedEndMinute, 9 * 60 + 35, '結束時刻永遠不動');
    });

    it('晚開始的上限是使用者設定的讓渡餘裕，不是程式常數；縮短的量逐筆記錄', () => {
      const slack = (seconds: number) => ({ charging: seconds, preTrip: seconds, mobile: seconds, carWash: seconds, maintenance: seconds });
      const runWithSlack = (seconds: number) => {
        const p = plan({ yardStartMinute: 9 * 60 + 30 });
        const result = insertMaintenanceTransferCards({
          timelines: p.timelines, topology: topology(), maintenanceBody: BODY as Record<string, unknown>,
          selectedRoutes: ROUTES, minimumRecoveryTimeSeconds: 0, collisionProtectionSeconds: 0,
          maintenanceEntrySlackBySection: slack(seconds),
        });
        return { p, result };
      };
      // 車 09:30 才空出來、M1 要 60 秒：整備至少要晚 60 秒開始。讓渡餘裕只給 30 秒 → 不能這樣排
      const tight = runWithSlack(30);
      assert.equal(tight.result.inserted, 0);
      assert.ok(tight.result.skipped.some((item) => item.blockId === 'yard-1'));
      // 讓渡餘裕 600 秒 → 排得出，而且記下晚了幾秒、剩多少、依據的上限
      const loose = runWithSlack(600);
      assert.equal(loose.result.inserted, 1);
      assert.deepEqual(
        loose.result.yardWorkShortened.map((item) => [item.blockId, item.kind, item.seconds, item.limitSeconds]),
        [['yard-1', 'late-start', 60, 600]],
      );
    });

    it('移動可以佔用作業開頭、低於設定作業時長（使用者 2026-09-30），逐筆揭露；但不能歸零', () => {
      const bodyWith = (minutes: number) => ({
        maintenance: { ...BODY.maintenance, cycleConditions: [{ durationMinutes: '2' }, { durationMinutes: String(minutes) }] },
      });
      const tryRun = (minutes: number) => {
        // 保養 09:30–09:35，車 09:30 空出來、最快 09:31 進得去 → 最多剩 4 分鐘
        const p = plan({ yardStartMinute: 9 * 60 + 30 });
        p.timelines[0]!.blocks.find((b) => b.id === 'yard-1')!.plannedEndMinute = 9 * 60 + 35;
        return run(p, bodyWith(minutes));
      };
      assert.equal(tryRun(4).inserted, 1, '設定 4 分鐘：剩 4 分鐘');
      const under = tryRun(5);
      assert.equal(under.inserted, 1, '設定 5 分鐘：剩 4 分鐘也排，移動佔用開頭');
      const shortened = under.yardWorkShortened.find((item) => item.blockId === 'yard-1')!;
      assert.ok(shortened.remainingWorkSeconds < shortened.minimumWorkSeconds, '低於設定作業時長要記下來');
      assert.equal(shortened.minimumWorkSeconds, 300);
    });

    it('挑最快到得了的設施', () => {
      const p = plan({ yardStartMinute: 10 * 60 });
      run(p);
      const card = p.timelines[0]!.blocks.find((b) => b.source === 'yard_entry_move')!;
      assert.equal(card.yardExitFacilityLabel, 'M1', 'M1 60 秒比 M2 120 秒快');
      assert.equal(card.travelSeconds, 60);
    });

    it('兩條時間線會在同一個共用轉折點碰頭時，把出發時刻挪開——不是放棄整張卡', () => {
      // 兩列車都是 09:30 跑完正線、都要進 M1 保養，但停在<strong>不同的站</strong>（N2W、S2）。
      // 兩條入廠路徑在共用轉折點 J 會合，抵達 J 的時刻完全相同：物理上不可能兩台車同時出現在同一個點。
      // （舊版讓兩台車同一刻停在同一站 N2W——那本身就是站位重疊，載客車的停靠也是預約之後就不成立。）
      const shared: PointTopology = {
        ...emptyPointTopology(),
        nodes: [
          { id: 'n-n2w', kind: 'docking', label: 'N2W', stationId: 'station_n2w', x: 0, y: 0, color: '#111111' },
          { id: 'n-s2', kind: 'docking', label: 'S2', stationId: 'station_s2', x: 0, y: 0, color: '#111111' },
          { id: 'J', kind: 'waypoint', label: 'J', x: 0, y: 0, color: '#111111' },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#222222' },
          { id: 'M2', kind: 'facility', label: 'M2', x: 0, y: 0, color: '#222222' },
        ],
        edges: [edge('n-n2w', 'J', 30), edge('n-s2', 'J', 30), edge('J', 'M1', 30), edge('J', 'M2', 30)],
      };
      const routes = [
        ...(ROUTES as never as Array<Record<string, unknown>>),
        { ...(ROUTES as never as Array<Record<string, unknown>>)[0], routeId: 'as2', routeCode: 'AS', routeName: 'A>S2', stationIds: ['station_a', 'station_s2'] },
      ] as never as Parameters<typeof insertMaintenanceTransferCards>[0]['selectedRoutes'];
      const row1 = plan({ yardStartMinute: 10 * 60, row: 1 });
      const row2 = plan({ yardStartMinute: 10 * 60, row: 2 });
      (row2.timelines[0]!.blocks[0] as { routeId: string }).routeId = 'as2';
      const p: GeneratedSchedulePlan = {
        timelines: [...row1.timelines, ...row2.timelines],
      } as never as GeneratedSchedulePlan;

      const result = insertMaintenanceTransferCards({
        timelines: p.timelines,
        topology: shared,
        maintenanceBody: { maintenance: { stepEnabled: true, equipmentRows: [{ id: 'r1', mapCode: 'M1' }, { id: 'r2', mapCode: 'M2' }] } },
        selectedRoutes: routes,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 30,
      });

      assert.equal(
        countCards(p.timelines, 'yard_entry_move'), 2,
        '兩條線都要排得出入廠卡——共用轉折點會碰頭是常態，該由排班挪開時刻解掉',
      );
      assert.equal(
        result.skipped.some((s) => /轉折點撞上/.test(s.reason)), false,
        '挪得開就不該回報排不出來',
      );

      const row1Card = p.timelines[0]!.blocks.find((b) => b.source === 'yard_entry_move')!;
      const row2Card = p.timelines[1]!.blocks.find((b) => b.source === 'yard_entry_move')!;
      assert.equal(row1Card.plannedStartMinute, 9 * 60 + 30, '先處理的那條照原本最早時刻走');
      // 經過 J 的時刻＝出發＋30 秒；移動車經過同一個點要錯開 1 倍碰撞保護（30 秒）
      const gapSeconds =
        Math.abs(row2Card.plannedStartMinute - row1Card.plannedStartMinute) * 60;
      assert.ok(
        gapSeconds >= 30 - 1e-9,
        `第二條要往後挪開至少 30 秒，實際只差 ${gapSeconds} 秒`,
      );
      // 挪開的代價是整備晚一點開始，但結束時刻不動——入廠卡的規則沒變
      const row2Yard = p.timelines[1]!.blocks.find((b) => b.id === 'yard-2')!;
      assert.equal(row2Yard.plannedEndMinute, 11 * 60, '整備結束時刻仍然不動');
    });

    it('沒有設定碰撞保護時間（0）就不擋——維持原本可以同時經過的行為', () => {
      const row1 = plan({ yardStartMinute: 10 * 60, row: 1 });
      const row2 = plan({ yardStartMinute: 10 * 60, row: 2 });
      const p: GeneratedSchedulePlan = {
        timelines: [...row1.timelines, ...row2.timelines],
      } as never as GeneratedSchedulePlan;

      const result = insertMaintenanceTransferCards({
        timelines: p.timelines,
        topology: topology(),
        maintenanceBody: BODY,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
      });

      assert.equal(
        countCards(p.timelines, 'yard_entry_move'), 2,
        '碰撞保護時間是 0 就不加這層限制，兩條線都插得出入廠卡',
      );
      assert.equal(result.skipped.filter((s) => /轉折點撞上/.test(s.reason)).length, 0);
    });

    it('連續整備串只在串首入廠，不會每段都插', () => {
      const p = plan({ yardStartMinute: 10 * 60, extraYardAfter: true });
      run(p);
      assert.equal(countCards(p.timelines, 'yard_entry_move'), 1);
    });

    it('整備任務沒設定該類設施時回報，不硬插', () => {
      const p = plan({ yardStartMinute: 10 * 60 });
      const result = run(p, { maintenance: { stepEnabled: true, equipmentRows: [] } });
      assert.equal(countCards(p.timelines, 'yard_entry_move'), 0);
      assert.ok(result.skipped.some((s) => /沒設定這一類的設施/.test(s.reason)));
    });

    it('拓樸到不了該設施時回報（方向不對就是逆行，不會自己反向走）', () => {
      const p = plan({ yardStartMinute: 10 * 60 });
      const reversed = topology();
      // 把邊全部翻成「設施 → 站」，入廠方向就沒有了
      reversed.edges = reversed.edges.map((e) => ({
        ...e,
        fromNodeId: e.toNodeId,
        toNodeId: e.fromNodeId,
      }));
      const result = run(p, BODY, reversed);
      assert.equal(result.inserted, 0);
      // 要講出缺的是哪一段（起終點），不是只說「沒有路徑」
      assert.match(result.skipped[0]!.reason, /到不了（拓樸上沒有「N2W」到「M1」的路徑）/);
      // 種類用欄位標明（呼叫端靠它判斷，不從原因文字猜）
      assert.equal(result.skipped[0]!.transferKind, 'entry');
    });

    it('沒有拓樸時安靜略過，不當成錯誤', () => {
      const p = plan({ yardStartMinute: 10 * 60 });
      const result = insertMaintenanceTransferCards({
        timelines: p.timelines,
        topology: null,
        maintenanceBody: BODY,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
      });
      assert.equal(result.inserted, 0);
      assert.equal(result.skipped.length, 0);
    });
  });

  describe('出廠（MO）：只在串尾補，往前貼齊、零秒緩衝，空間不夠可吃整備尾巴', () => {
    /** M1(30s)／M2(60s) → station_4；M 系是保養設施 */
    function topology(): PointTopology {
      return {
        ...emptyPointTopology(),
        nodes: [
          {
            id: 'n-station4',
            kind: 'docking',
            label: 'T3上行',
            stationId: 'station_4',
            x: 0,
            y: 0,
            color: '#111111',
          },
          { id: 'fac-m1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#222222' },
          { id: 'fac-m2', kind: 'facility', label: 'M2', x: 0, y: 0, color: '#222222' },
          // M3：設施存在、也設定給保養用，但拓樸上沒有連到 station_4——
          // 用來跟「這一類根本沒設施」區分開。
          { id: 'fac-m3', kind: 'facility', label: 'M3', x: 0, y: 0, color: '#222222' },
        ],
        edges: [edge('fac-m1', 'n-station4', 30), edge('fac-m2', 'n-station4', 60)],
      };
    }

    const MAINTENANCE_BODY = {
      maintenance: {
        stepEnabled: true,
        equipmentRows: [{ id: 'r1', mapCode: 'M1' }, { id: 'r2', mapCode: 'M2' }],
      },
    };

    const SELECTED_ROUTES = [
      { routeId: 'route_tn', routeName: 'TN', stationIds: ['station_4', 'station_2'] },
    ] as never as Parameters<typeof insertMaintenanceTransferCards>[0]['selectedRoutes'];

    function buildTimelines(args: {
      yardStartMinute: number;
      yardEndMinute: number;
      departMinute: number;
    }): GeneratedSchedulePlan['timelines'] {
      return [
        {
          row: 1,
          blocks: [
            {
              id: 'yard-1',
              timelineRow: 1,
              taskType: 'servicing',
              label: '保養',
              anchorStartMinute: args.yardStartMinute,
              plannedStartMinute: args.yardStartMinute,
              plannedEndMinute: args.yardEndMinute,
              travelSeconds: 0,
              dwellSeconds: 0,
              source: 'template_bar',
            },
            {
              id: 'trip-1',
              timelineRow: 1,
              taskType: 'passenger',
              label: 'TN',
              routeId: 'route_tn',
              anchorStartMinute: args.departMinute,
              plannedStartMinute: args.departMinute,
              plannedEndMinute: args.departMinute + 5,
              travelSeconds: 300,
              dwellSeconds: 0,
              source: 'entry_service',
            },
          ],
        },
      ] as never as GeneratedSchedulePlan['timelines'];
    }

    function run(
      timelines: GeneratedSchedulePlan['timelines'],
      body: Record<string, unknown> = MAINTENANCE_BODY,
      topo: PointTopology = topology(),
    ) {
      return insertMaintenanceTransferCards({
        timelines,
        topology: topo,
        maintenanceBody: body,
        selectedRoutes: SELECTED_ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });
    }

    it('卡片結束時刻貼齊下一段發車（零秒緩衝），且往前推出開始時刻', () => {
      // 保養 00:00–01:00，發車 01:10 → 有 10 分鐘空檔，M1 只要 30 秒
      const timelines = buildTimelines({
        yardStartMinute: 0,
        yardEndMinute: 60,
        departMinute: 70,
      });
      const result = run(timelines);

      assert.equal(result.inserted, 1);
      const card = timelines[0]!.blocks.find((b) => b.source === 'yard_exit_move');
      assert.ok(card);
      // 貼齊：結束 == 下一段發車
      assert.equal(card.plannedEndMinute, 70);
      // 往前推 30 秒
      assert.equal(card.plannedStartMinute, 70 - 0.5);
      assert.equal(card.travelSeconds, 30);
    });

    it('挑最快的那一台具體設施，並帶出設施代號', () => {
      const timelines = buildTimelines({
        yardStartMinute: 0,
        yardEndMinute: 60,
        departMinute: 70,
      });
      run(timelines);
      const card = timelines[0]!.blocks.find((b) => b.source === 'yard_exit_move');
      // M1(30s) 比 M2(60s) 快
      assert.equal(card?.yardExitFacilityLabel, 'M1');
      assert.equal(card?.yardExitFacilityNodeId, 'fac-m1');
      assert.equal(card?.yardExitStationId, 'station_4');
      assert.equal(card?.yardExitSectionCode, 'M');
    });

    it('下一段時間一律不動', () => {
      const timelines = buildTimelines({
        yardStartMinute: 0,
        yardEndMinute: 60,
        departMinute: 70,
      });
      run(timelines);
      const trip = timelines[0]!.blocks.find((b) => b.id === 'trip-1');
      assert.equal(trip?.plannedStartMinute, 70);
      assert.equal(trip?.plannedEndMinute, 75);
    });

    it('整備完零秒就要發車：不吃尾巴，回報下一班要晚多少（白皮書 YARD-07）', () => {
      // 保養 00:00–01:10，發車也在 01:10 → 完全沒有空檔
      const timelines = buildTimelines({
        yardStartMinute: 0,
        yardEndMinute: 70,
        departMinute: 70,
      });
      const result = run(timelines);

      assert.equal(result.inserted, 0, '放不下就不插卡，不截短整備');
      assert.equal(result.ateYardTail, 0);
      const yard = timelines[0]!.blocks.find((b) => b.id === 'yard-1');
      assert.equal(yard?.plannedEndMinute, 70, '整備做滿到原訂結束');
      const skip = result.skipped.find((item) => item.blockId === 'yard-1' && item.transferKind === 'exit');
      assert.ok(skip, '排不出要回報');
      assert.match(skip.reason, /^排不出出廠卡/);
      // M1 出場 30 秒 → 下一班至少晚 30 秒，交給呼叫端連同後續班次一起評估
      assert.deepEqual(skip?.exitDelay, { nextBlockId: 'trip-1', seconds: 30 });
      assert.equal(result.yardWorkShortened.length, 0);
    });

    it('待命不是作業：出場時間不夠時仍可提早離開待命', () => {
      const timelines = buildTimelines({
        yardStartMinute: 0,
        yardEndMinute: 70,
        departMinute: 70,
      });
      const yardBlock = timelines[0]!.blocks.find((b) => b.id === 'yard-1')!;
      yardBlock.taskType = 'standby';
      yardBlock.label = '待命';
      const result = run(timelines, { mobile: { stepEnabled: true, equipmentRows: [{ id: 'r1', mapCode: 'M1' }] } });
      assert.equal(result.inserted, 1);
      const card = timelines[0]!.blocks.find((b) => b.source === 'yard_exit_move');
      assert.equal(card?.plannedEndMinute, 70);
      assert.equal(card?.plannedStartMinute, 70 - 0.5);
      assert.equal(yardBlock.plannedEndMinute, 70 - 0.5, '待命提早 30 秒結束，車開去發車站');
    });

    it('同一台設施同一時刻不給兩列車用，用完就回報排不出來', () => {
      const timelines = buildTimelines({
        yardStartMinute: 0,
        yardEndMinute: 60,
        departMinute: 70,
      });
      // 第 2、3 列同時段保養：M1、M2 各一台，第 3 列就沒設施可用
      for (const row of [2, 3]) {
        const clone = buildTimelines({
          yardStartMinute: 0,
          yardEndMinute: 60,
          departMinute: 70,
        })[0]!;
        clone.row = row;
        for (const block of clone.blocks) {
          block.timelineRow = row;
          block.id = `${block.id}-r${row}`;
        }
        timelines.push(clone);
      }

      const result = run(timelines);
      assert.equal(countCards(timelines, 'yard_exit_move'), 2, '只有 M1、M2 兩台，第 3 列排不出出廠卡');
      assert.ok(result.skipped.some((s) => /被別列車佔著/.test(s.reason)));
    });

    it('拓樸上設施沒有連到下一段起點站時，回報而不硬塞', () => {
      const timelines = buildTimelines({
        yardStartMinute: 0,
        yardEndMinute: 60,
        departMinute: 70,
      });
      const result = run(
        timelines,
        // 保養設施改成 M3：設施存在，但拓樸上沒有連到 station_4
        { maintenance: { stepEnabled: true, equipmentRows: [{ id: 'r', mapCode: 'M3' }] } },
      );
      assert.equal(countCards(timelines, 'yard_exit_move'), 0);
      // 訊息要印使用者看得懂的站名，不是 station_4 這種內部 id
      assert.ok(
        result.skipped.some((s) => /到不了「T3上行」/.test(s.reason)),
        `要用站名回報，實際：${result.skipped.map((s) => s.reason).join(' / ')}`,
      );
    });
  });

  describe('整備間轉場：串內部兩段不同類型整備銜接，出廠卡＋入廠卡成對', () => {
    /**
     * E1（充電）── 30s ──> N2W ── 200s ──> T3 ── 30s ──> M1（保養）
     * 跟真實場域同形狀：設施→鄰站→（跨區）→鄰站→設施。
     */
    function topology(): PointTopology {
      return {
        ...emptyPointTopology(),
        nodes: [
          { id: 'E1', kind: 'facility', label: 'E1', x: 0, y: 0, color: '#111111' },
          { id: 'N2W', kind: 'docking', label: 'N2W', x: 0, y: 0, color: '#222222' },
          { id: 'T3', kind: 'docking', label: 'T3', x: 0, y: 0, color: '#222222' },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#111111' },
        ],
        edges: [
          edge('E1', 'N2W', 30),
          edge('N2W', 'T3', 200),
          edge('T3', 'M1', 30),
        ],
      };
    }

    const BODY = {
      charging: { stepEnabled: true, equipmentRows: [{ id: 'r1', mapCode: 'E1' }] },
      maintenance: { stepEnabled: true, equipmentRows: [{ id: 'r2', mapCode: 'M1' }] },
    };

    const ROUTES: Parameters<typeof insertMaintenanceTransferCards>[0]['selectedRoutes'] = [];

    /** 充電 07:00–07:10（分鐘制），保養 07:10–10:50 */
    function plan(): GeneratedSchedulePlan {
      return {
        timelines: [
          {
            row: 1,
            blocks: [
              {
                id: 'charging-1',
                timelineRow: 1,
                taskType: 'charging',
                label: '充電',
                anchorStartMinute: 400,
                plannedStartMinute: 400,
                plannedEndMinute: 430,
                travelSeconds: 0,
                dwellSeconds: 0,
                source: 'template_bar',
              },
              {
                id: 'servicing-1',
                timelineRow: 1,
                taskType: 'servicing',
                label: '保養',
                anchorStartMinute: 430,
                plannedStartMinute: 430,
                plannedEndMinute: 650,
                travelSeconds: 0,
                dwellSeconds: 0,
                source: 'template_bar',
              },
            ],
          },
        ],
      } as never as GeneratedSchedulePlan;
    }

    function run(
      p: GeneratedSchedulePlan,
      topo: PointTopology = topology(),
      body: unknown = BODY,
      areas: Parameters<typeof insertMaintenanceTransferCards>[0]['areas'] = [],
    ) {
      return insertMaintenanceTransferCards({
        timelines: p.timelines,
        topology: topo,
        areas,
        maintenanceBody: body as Record<string, unknown>,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });
    }

    it('後一段的時長剛好等於整備設定的作業時長：前一段不截尾，移動佔用後一段開頭並揭露（使用者 2026-09-30）', () => {
      const p = plan();
      p.timelines[0]!.blocks.find((b) => b.id === 'servicing-1')!.plannedEndMinute = 460;
      const body = { ...BODY, maintenance: { ...BODY.maintenance, cycleConditions: [{ durationMinutes: '30' }] } };
      const result = run(p, topology(), body);
      assert.equal(result.skipped.filter((x) => x.fromTaskType === 'charging').length, 0);
      const blocks = p.timelines[0]!.blocks;
      assert.equal(blocks.find((b) => b.id === 'charging-1')!.plannedEndMinute, 430, '充電做滿原訂時長');
      const servicing = blocks.find((b) => b.id === 'servicing-1')!;
      assert.ok(servicing.plannedStartMinute > 430, '保養開頭被移動佔用');
      assert.equal(servicing.plannedEndMinute, 460, '保養結束不動');
      const shortened = result.yardWorkShortened.find((item) => item.blockId === 'servicing-1')!;
      assert.equal(shortened.kind, 'late-start');
      assert.ok(shortened.remainingWorkSeconds < shortened.minimumWorkSeconds, '低於設定作業時長 30 分，揭露');
    });

    it('轉折點被別列車佔著：只能晚一點出廠（後一段晚開始），不能提早離開前一段', () => {
      const p = plan();
      const passN2W = 430 * 60 + 30;
      const result = insertMaintenanceTransferCards({
        timelines: p.timelines, topology: topology(), areas: [],
        maintenanceBody: BODY as Record<string, unknown>, selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0, collisionProtectionSeconds: 30, sectionCodes: SECTION_CODES,
        reservedJunctionPasses: [{ nodeId: 'N2W', instant: passN2W, timelineRow: 9 }],
      });
      assert.equal(result.skipped.filter((x) => x.fromTaskType === 'charging').length, 0);
      const charging = p.timelines[0]!.blocks.find((b) => b.id === 'charging-1')!;
      const servicing = p.timelines[0]!.blocks.find((b) => b.id === 'servicing-1')!;
      assert.equal(charging.plannedEndMinute, 430, '充電照原訂結束，不提早也不延長');
      const exit = p.timelines[0]!.blocks.find((b) => b.id.startsWith('yardtransit-out-charging-1'))!;
      assert.ok(exit.plannedStartMinute * 60 >= 430 * 60 + 30, `出廠 ${exit.plannedStartMinute * 60} 要晚於轉折點預約`);
      assert.equal(servicing.plannedEndMinute, 650);
      // 車在充電格裡多等的那段仍佔著格位
      const occupancy = collectFacilityOccupancies(p.timelines).find((item) => item.blockIds.includes('charging-1'))!;
      assert.ok(occupancy.actualDepartMinute >= exit.plannedStartMinute - 1e-9);
    });

    it('前一段是待命：可以提早離開待命，把移動時間讓給有作業時長的後一段', () => {
      const p = plan();
      const first = p.timelines[0]!.blocks.find((b) => b.id === 'charging-1')!;
      first.taskType = 'standby';
      first.label = '待命';
      p.timelines[0]!.blocks.find((b) => b.id === 'servicing-1')!.plannedEndMinute = 460;
      const body = {
        mobile: { stepEnabled: true, equipmentRows: [{ id: 'r1', mapCode: 'E1' }] },
        maintenance: { ...BODY.maintenance, cycleConditions: [{ durationMinutes: '30' }] },
      };
      const result = run(p, topology(), body);
      assert.equal(result.skipped.filter((x) => x.fromTaskType === 'standby').length, 0);
      const servicing = p.timelines[0]!.blocks.find((b) => b.id === 'servicing-1')!;
      assert.equal(servicing.plannedEndMinute, 460);
      assert.ok(first.plannedEndMinute <= 430, '待命不會延長');
      // 待命提早離開或保養開頭被佔用，兩者都可能；逐筆揭露，保養不歸零
      assert.ok(servicing.plannedEndMinute - servicing.plannedStartMinute > 0);
    });

    it('兩段都有作業時長要求、空檔放不下移動：前一段不截尾，後一段開頭被佔用（低於設定、揭露）', () => {
      const p = plan();
      const first = p.timelines[0]!.blocks.find((b) => b.id === 'charging-1')!;
      first.taskType = 'inspection';
      first.plannedStartMinute = 425;
      p.timelines[0]!.blocks.find((b) => b.id === 'servicing-1')!.plannedEndMinute = 460;
      const body = {
        preTrip: { stepEnabled: true, equipmentRows: [{ id: 'r1', mapCode: 'E1' }], operationDurationMinutes: '5' },
        maintenance: { ...BODY.maintenance, cycleConditions: [{ durationMinutes: '30' }] },
      };
      const result = run(p, topology(), body);
      assert.equal(result.skipped.filter((x) => x.fromTaskType === 'inspection').length, 0);
      assert.equal(first.plannedEndMinute, 430, '行檢做滿，不截尾');
      const servicing = p.timelines[0]!.blocks.find((b) => b.id === 'servicing-1')!;
      assert.ok(servicing.plannedStartMinute > 430 && servicing.plannedStartMinute < 460);
    });

    it('移動時間比後一段整段還長：排不出（整備不能歸零）', () => {
      const p = plan();
      const servicing = p.timelines[0]!.blocks.find((b) => b.id === 'servicing-1')!;
      servicing.plannedEndMinute = 433; // 只有 3 分鐘，移動要 260 秒
      const result = run(p);
      assert.equal(result.skipped.filter((x) => x.fromTaskType === 'charging').length, 1);
      assert.equal(servicing.plannedStartMinute, 430, '排不出就不動');
    });

    it('轉場沒有空檔時保留整段充電，不挪用充電開頭', () => {
      const p = plan();
      const [first, second] = p.timelines[0]!.blocks;
      first!.taskType = 'servicing';
      second!.taskType = 'charging';
      const { plannedStartMinute, plannedEndMinute } = second!;
      const result = run(p);
      assert.ok(result.skipped.some((item) => item.fromTaskType === 'servicing'));
      assert.equal(second!.plannedStartMinute, plannedStartMinute);
      assert.equal(second!.plannedEndMinute, plannedEndMinute);
    });

    it('前一段跑滿全長、結束時刻不動；後一段開始被推遲、結束時刻不動', () => {
      const p = plan();
      const result = run(p);

      assert.equal(result.laterTaskCompressed, 1);
      assert.equal(
        result.skipped.filter((x) => x.fromTaskType === 'charging').length, 0,
        '充電→保養這個方向要排得出來（反方向繞回隔天的那一對不在這則測試範圍）',
      );

      const blocks = p.timelines[0]!.blocks;
      const charging = blocks.find((b) => b.id === 'charging-1')!;
      const servicing = blocks.find((b) => b.id === 'servicing-1')!;

      assert.equal(charging.plannedStartMinute, 400, '前一段開始不得更動');
      assert.equal(charging.plannedEndMinute, 430, '前一段結束不得更動——它已經做滿全長');
      assert.equal(servicing.plannedEndMinute, 650, '後一段結束不得更動');
      // 移動總秒數 30+200+30=260s=4.333分；後一段開始被推遲同樣的量
      assert.equal(servicing.plannedStartMinute, 430 + 260 / 60);
    });

    it('插入的是兩張卡——出廠卡緊接入廠卡，不是合併成一張', () => {
      const p = plan();
      run(p);
      const blocks = p.timelines[0]!.blocks;
      const mo = blocks.find((b) => b.source === 'yard_exit_move')!;
      const mi = blocks.find((b) => b.source === 'yard_entry_move')!;
      assert.ok(mo, '要有一張 MO 出廠卡');
      assert.ok(mi, '要有一張 MI 入廠卡');
      assert.equal(mo.source, 'yard_exit_move');
      assert.equal(mi.source, 'yard_entry_move');
      // 出廠卡結束＝入廠卡開始，中間不留縫隙也不重疊
      assert.equal(mo.plannedEndMinute, mi.plannedStartMinute);
    });

    it('出廠卡代號用來源類型（充電=E）；入廠卡代號用目的類型（保養=M）', () => {
      const p = plan();
      run(p);
      const blocks = p.timelines[0]!.blocks;
      const mo = blocks.find((b) => b.source === 'yard_exit_move')!;
      const mi = blocks.find((b) => b.source === 'yard_entry_move')!;
      assert.equal(mo.yardExitSectionCode, 'E');
      assert.equal(mi.yardExitSectionCode, 'M');
      // 沒有固定的 MO／MI 標籤，標題文字跟著來源 taskType 動態算
      assert.equal(mo.yardExitSectionLabel, '充電');
      assert.equal(mi.yardExitSectionLabel, '保養');
    });

    it('出廠卡是離開來源設施專屬的第一段邊；入廠卡吸收掉中間所有正線轉乘', () => {
      const p = plan();
      run(p);
      const blocks = p.timelines[0]!.blocks;
      const mo = blocks.find((b) => b.source === 'yard_exit_move')!;
      const mi = blocks.find((b) => b.source === 'yard_entry_move')!;
      assert.equal(mo.yardExitFacilityLabel, 'E1');
      assert.equal(mo.yardExitStationId, 'N2W', '分界點是第一段邊的終點');
      assert.equal(mo.travelSeconds, 30, '出廠卡只有來源設施自己專屬的第一段邊');
      assert.equal(mi.yardExitStationId, 'N2W', '入廠卡從分界點接續');
      assert.equal(mi.yardExitFacilityLabel, 'M1');
      assert.equal(mi.travelSeconds, 230, '剩下的 200+30 秒都算在入廠卡');
    });

    it('兩座設施在同一個 Area、但拓樸不連通：不能當 0 秒瞬移，要報缺哪一段並擋下', () => {
      // 2026-09-28 起：Area 是地圖上的容器，不代表裡面任兩點可以瞬間抵達。
      // 先前這種情形當 0 秒示意轉移，排出來的時刻與佔用都不成立。
      const disconnectedTopology: PointTopology = {
        ...emptyPointTopology(),
        nodes: [
          { id: 'E2', kind: 'facility', label: 'E2', x: 0, y: 0, color: '#111111' },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#111111' },
        ],
        edges: [],
      };
      const areas = [
        {
          id: 'area-193',
          customName: '維修充電共用區',
          facilities: [
            { id: 'E2', type: 'Facility' },
            { id: 'M1', type: 'Facility' },
          ],
        },
      ] as never as Parameters<typeof insertMaintenanceTransferCards>[0]['areas'];
      const p = plan();
      const result = run(
        p,
        disconnectedTopology,
        { charging: { stepEnabled: true, equipmentRows: [{ id: 'r1', mapCode: 'E2' }] },
          maintenance: { stepEnabled: true, equipmentRows: [{ id: 'r2', mapCode: 'M1' }] } },
        areas,
      );
      const failed = result.skipped.filter((x) => x.fromTaskType === 'charging');
      assert.equal(failed.length, 1, '同區域但沒有路徑：轉場排不出');
      assert.notEqual(failed[0]!.necessity, 'not_needed');
      assert.match(failed[0]!.reason, /拓樸上沒有「E2」到「M1」的路徑/);
      assert.equal(p.timelines[0]!.blocks.filter((b) => b.id.startsWith('yardtransit-')).length, 0, '不插 0 秒示意卡');
    });

    it('路徑上有一段沒填行駛時間：不當 0 秒，報出缺時間的那一段', () => {
      const topologyWithGap: PointTopology = {
        ...emptyPointTopology(),
        nodes: [
          { id: 'E2', kind: 'facility', label: 'E2', x: 0, y: 0, color: '#111111' },
          { id: 'gate', kind: 'waypoint', label: '入口', x: 0, y: 0, color: '#111111' },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#111111' },
        ],
        edges: [
          edge('E2', 'gate', 30),
          { ...edge('gate', 'M1', 0), minTravelTimeSeconds: null, avgTravelTimeSeconds: null } as never,
        ],
      } as never as PointTopology;
      const p = plan();
      const result = run(
        p,
        topologyWithGap,
        { charging: { stepEnabled: true, equipmentRows: [{ id: 'r1', mapCode: 'E2' }] },
          maintenance: { stepEnabled: true, equipmentRows: [{ id: 'r2', mapCode: 'M1' }] } },
      );
      const failed = result.skipped.filter((x) => x.fromTaskType === 'charging');
      assert.equal(failed.length, 1);
      assert.match(failed[0]!.reason, /「入口」→「M1」 沒有行駛時間/);
      // 結構化：缺哪一段、是不是只輸在缺資料（呼叫端據此不再搜移動時刻）
      assert.deepEqual(failed[0]!.missingTravelTimeEdges?.map((item) => [item.fromLabel, item.toLabel]), [['入口', 'M1']]);
      assert.equal(failed[0]!.onlyMissingData, true);
    });

    it('缺時間的那段有別條資料完整的路可繞：照那條走，不報缺資料', () => {
      const topologyWithDetour: PointTopology = {
        ...emptyPointTopology(),
        nodes: [
          { id: 'E2', kind: 'facility', label: 'E2', x: 0, y: 0, color: '#111111' },
          { id: 'gate', kind: 'waypoint', label: '入口', x: 0, y: 0, color: '#111111' },
          { id: 'side', kind: 'waypoint', label: '側門', x: 0, y: 0, color: '#111111' },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#111111' },
        ],
        edges: [
          edge('E2', 'gate', 30),
          { ...edge('gate', 'M1', 0), minTravelTimeSeconds: null, avgTravelTimeSeconds: null } as never,
          edge('E2', 'side', 40),
          edge('side', 'M1', 40),
        ],
      } as never as PointTopology;
      const p = plan();
      const result = run(
        p,
        topologyWithDetour,
        { charging: { stepEnabled: true, equipmentRows: [{ id: 'r1', mapCode: 'E2' }] },
          maintenance: { stepEnabled: true, equipmentRows: [{ id: 'r2', mapCode: 'M1' }] } },
      );
      assert.equal(result.skipped.filter((x) => x.fromTaskType === 'charging').length, 0);
      const via = p.timelines[0]!.blocks
        .filter((b) => b.id.startsWith('yardtransit-'))
        .flatMap((b) => b.yardMoveViaLabels ?? []);
      assert.ok(via.includes('側門'), via.join('>'));
      assert.ok(!via.includes('入口'), via.join('>'));
    });

    it('同一個 Area 但拓樸查得到路徑：照實際路徑給時間，不當 0 秒（整張圖一個 Area 的情形）', () => {
      // 2026-09-27 模擬器驗收：整張圖只有一個 Area，所有整備間轉場都成了 0 秒，
      // 實際要開 60～270 秒，車到不了。有路徑就是真的要開。
      const areas = [
        {
          id: 'area-all',
          customName: '整張圖',
          facilities: [
            { id: 'E1', type: 'Facility' },
            { id: 'M1', type: 'Facility' },
          ],
        },
      ] as never as Parameters<typeof insertMaintenanceTransferCards>[0]['areas'];
      const p = plan();
      const result = run(p, undefined, undefined, areas);
      assert.equal(result.skipped.filter((x) => x.fromTaskType === 'charging').length, 0);
      const blocks = p.timelines[0]!.blocks;
      const mo = blocks.find((b) => b.source === 'yard_exit_move' && b.id.includes('charging-1'))!;
      const mi = blocks.find((b) => b.source === 'yard_entry_move' && b.id.includes('servicing-1'))!;
      assert.equal(mo.travelSeconds, 30, '同 Area 仍照拓樸：出廠卡是第一段邊');
      assert.equal(mi.travelSeconds, 230);
      assert.equal(mo.yardExitStationId, 'N2W', '分界點照實際路徑');
      const servicing = blocks.find((b) => b.id === 'servicing-1')!;
      assert.equal(servicing.plannedStartMinute, 430 + 260 / 60, '後一段開始被推遲實際移動的時間');
    });

    it('兩座設施不在同一個 Area（或沒有 Area 資料）時，照樣走拓樸找路徑', () => {
      const p = plan();
      // 不傳 areas（預設空陣列）——沒有 Area 資料就不算同區域，跟原本一樣查拓樸
      const result = run(p);
      assert.equal(result.inserted, 1);
      const blocks = p.timelines[0]!.blocks;
      const mo = blocks.find((b) => b.source === 'yard_exit_move')!;
      assert.equal(mo.travelSeconds, 30, '沒有 Area 資料就不是同區域，維持查拓樸的正常時長');
    });

    it('同類型銜接不需要轉場，不插卡', () => {
      const p: GeneratedSchedulePlan = {
        timelines: [
          {
            row: 1,
            blocks: [
              { ...plan().timelines[0]!.blocks[1]!, id: 'a', taskType: 'servicing' },
              {
                ...plan().timelines[0]!.blocks[1]!,
                id: 'b',
                taskType: 'servicing',
                plannedStartMinute: 650,
                plannedEndMinute: 700,
              },
            ],
          },
        ],
      } as never as GeneratedSchedulePlan;
      const result = run(p);
      assert.equal(result.inserted, 0);
      // 同類型銜接本身不該有任何回報——它是「不需要卡」，不是「排不出卡」
      assert.equal(
        result.skipped.some((s) => s.fromTaskType != null || s.toTaskType != null),
        false,
        '同類型銜接不需要轉場，不該回報轉場排不出來',
      );
      // 這個 fixture 整列只有兩段保養、沒有任何正線，入廠與出廠都給不出卡。
      // 那是要讓使用者看到的（整天沒有載客班次），不能安靜吞掉。
      assert.equal(
        result.skipped.every((s) => s.reason.includes('沒有載客班次') && s.reason.includes('同格續留')),
        true,
        `剩下的回報應該都是「整列沒有載客班次」，實際：${result.skipped.map((s) => s.reason).join(' / ')}`,
      );
      // 整天沒有載客任務＝車沒有要去的地方，不是排不出卡：一律標成
      // necessity:'not_needed'，跟「有後續任務、卻排不出移動」的必要轉場
      // 失敗分開，不可以混在同一種分類裡。
      assert.equal(
        result.skipped.every((s) => s.necessity === 'not_needed'),
        true,
        `整天無載客班次的回報都該標 not_needed，實際：${JSON.stringify(result.skipped)}`,
      );
    });

    it('移動時間長到會把後一段推過結束時刻時，回報而不強插', () => {
      const p = plan();
      // 把後一段結束時刻改到很早，移動 260 秒（4.3 分）根本塞不下
      p.timelines[0]!.blocks[1]!.plannedEndMinute = 431;
      const result = run(p);
      const forwardSkip = result.skipped.find((x) => x.fromTaskType === 'charging');
      assert.ok(forwardSkip, '充電→保養這個方向要被擋下並回報');
      assert.match(forwardSkip.reason, /塞不進這段空檔/);
      assert.equal(forwardSkip.transferKind, 'transit');
      // 兩段都維持原樣
      assert.equal(p.timelines[0]!.blocks[0]!.plannedEndMinute, 430);
    });

    it('其中一種類型沒設定設施時回報，不硬插', () => {
      const p = plan();
      const result = run(p, topology(), { charging: { stepEnabled: true, equipmentRows: [] } });
      const forwardSkip = result.skipped.find((x) => x.fromTaskType === 'charging');
      assert.ok(forwardSkip, '充電→保養這個方向要被擋下並回報');
      assert.match(forwardSkip.reason, /沒設定設施/);
      // 這個 fixture 前後都有正線任務（見 plan()），車確實需要轉場，只是設施
      // 沒設定排不出來——是必要轉場失敗，不能標成 not_needed。
      assert.equal(
        forwardSkip.necessity,
        undefined,
        '有後續任務、只是排不出移動，necessity 不該是 not_needed',
      );
    });

    it('沒有拓樸時安靜略過，不當成錯誤', () => {
      const p = plan();
      const result = insertMaintenanceTransferCards({
        timelines: p.timelines,
        topology: null,
        maintenanceBody: BODY,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });
      assert.equal(result.inserted, 0);
      assert.equal(result.skipped.length, 0);
    });
  });

  describe('待命（standby）：設施優先、選點前瞻下一個任務', () => {
    /**
     * 兩個區域，各自有一個轉折點：
     *   E 區：E1 ──30s──> GATE_E ──30s──> E1（進出同一個閘門）
     *   M 區：M1 ──30s──> GATE_M ──30s──> M1
     * 兩個閘門之間 600 秒——所以「待在哪一區」對下一步的成本差很大。
     */
    function topology(): PointTopology {
      return {
        ...emptyPointTopology(),
        nodes: [
          { id: 'GATE_E', kind: 'docking', label: 'GATE_E', stationId: 'st_e', x: 0, y: 0, color: '#111' },
          { id: 'GATE_M', kind: 'docking', label: 'GATE_M', stationId: 'st_m', x: 0, y: 0, color: '#111' },
          { id: 'E1', kind: 'facility', label: 'E1', x: 0, y: 0, color: '#222' },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#222' },
        ],
        edges: [
          edge('GATE_E', 'E1', 30), edge('E1', 'GATE_E', 30),
          edge('GATE_M', 'M1', 30), edge('M1', 'GATE_M', 30),
          edge('GATE_E', 'GATE_M', 600), edge('GATE_M', 'GATE_E', 600),
        ],
      };
    }
    // 待命可掛 E1 與 M1 兩處；保養只能用 M1
    const BODY = {
      mobile: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'E1' }, { id: 'b', mapCode: 'M1' }] },
      maintenance: { stepEnabled: true, equipmentRows: [{ id: 'c', mapCode: 'M1' }] },
    };
    const ROUTES: Parameters<typeof insertMaintenanceTransferCards>[0]['selectedRoutes'] = [];

    function run(timelines: GeneratedSchedulePlan['timelines']) {
      return insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: BODY,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });
    }

    const yardBlock = (
      id: string, row: number, taskType: string, start: number, end: number,
    ) => ({
      id, timelineRow: row, taskType, label: taskType,
      anchorStartMinute: start, plannedStartMinute: start, plannedEndMinute: end,
      travelSeconds: 0, dwellSeconds: 0, source: 'template_bar',
    });

    it('待命選點看「下一個任務在哪」——下一段是保養（M 區）就待在 M 區', () => {
      // 待命 08:00–10:00，接著保養 10:00–12:00（只能在 M1）
      const timelines = [{
        row: 1,
        blocks: [
          yardBlock('standby-1', 1, 'standby', 8 * 60, 10 * 60),
          yardBlock('maint-1', 1, 'servicing', 10 * 60, 12 * 60),
        ],
      }] as never as GeneratedSchedulePlan['timelines'];

      run(timelines);
      const standby = timelines[0]!.blocks.find((b) => b.id === 'standby-1')!;
      const maint = timelines[0]!.blocks.find((b) => b.id === 'maint-1')!;
      assert.equal(maint.yardFacilityLabel, 'M1');
      assert.equal(
        standby.yardFacilityLabel, 'M1',
        '待命要待在下一段保養的同一區（出去 0 秒），不是隨便挑一個進得去的',
      );
    });

    it('設施優先：真整備先挑，待命只能拿剩下的', () => {
      // 兩列車時段完全重疊：保養只能用 M1，待命 M1/E1 都行 → 待命必須讓出 M1
      const timelines = [
        { row: 1, blocks: [yardBlock('standby-1', 1, 'standby', 8 * 60, 12 * 60)] },
        { row: 2, blocks: [yardBlock('maint-2', 2, 'servicing', 8 * 60, 12 * 60)] },
      ] as never as GeneratedSchedulePlan['timelines'];

      const result = run(timelines);
      const standby = timelines[0]!.blocks[0]!;
      const maint = timelines[1]!.blocks[0]!;
      assert.equal(maint.yardFacilityLabel, 'M1', '真整備優先拿到它唯一能用的 M1');
      assert.equal(standby.yardFacilityLabel, 'E1', '待命讓出 M1，去別的地方納涼');
      assert.equal(result.facilityUnavailable.length, 0);
    });

    it('同區域的待命佔用窗使用實際抵達時刻，不提早佔位', () => {
      const timelines = [{ row: 1, blocks: [
        { ...yardBlock('trip', 1, 'passenger', 469, 470), routeId: 'arrival', travelSeconds: 60 },
        yardBlock('standby', 1, 'standby', 480, 500),
      ] }, { row: 2, blocks: [yardBlock('maintenance', 2, 'servicing', 460, 470.25)] }] as never as GeneratedSchedulePlan['timelines'];
      insertMaintenanceTransferCards({
        timelines, topology: topology(),
        maintenanceBody: { ...BODY, maintenance: { stepEnabled: true, equipmentRows: [{ id: 'm', mapCode: 'E1' }] } },
        selectedRoutes: [{ routeId: 'arrival', stationIds: ['st_m', 'st_e'], minTravelTimeSeconds: 60,
          avgTravelTimeSeconds: 60 }] as never,
        minimumRecoveryTimeSeconds: 0, collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES, decideOnly: true,
        areas: [{ id: 'whole-map', facilities: [
          { id: 'E1', type: 'Facility' }, { id: 'M1', type: 'Facility' },
          { id: 'GATE_E', type: 'DockingPoint' },
          { id: 'GATE_M', type: 'DockingPoint' },
        ] }] as never,
      });
      // 前車 470.25 離開；本車實際 470.5 抵達，E1 可用。
      assert.equal(timelines[0]!.blocks.find((b) => b.id === 'standby')!.yardFacilityLabel, 'E1');
    });
  });

  describe('機動：跟待命同一套規則，但只停機動自己的停車格', () => {
    function topology(): PointTopology {
      return {
        ...emptyPointTopology(),
        nodes: [
          { id: 'n-t3', kind: 'docking', label: 'T3上行', stationId: 'station_t3', x: 0, y: 0, color: '#111' },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#222' },
          { id: 'H2', kind: 'facility', label: 'H2', x: 0, y: 0, color: '#222' },
        ],
        edges: [edge('n-t3', 'M1', 60), edge('M1', 'n-t3', 60), edge('n-t3', 'H2', 60), edge('H2', 'n-t3', 60)],
      };
    }

    it('待命停待命的格子，機動停機動的格子，彼此不借用', () => {
      const timelines = [
        { row: 1, blocks: [{
          id: 'standby-1', timelineRow: 1, taskType: 'standby', label: '待命',
          anchorStartMinute: 8 * 60, plannedStartMinute: 8 * 60, plannedEndMinute: 11 * 60,
          travelSeconds: 0, dwellSeconds: 0, source: 'template_bar',
        }] },
        { row: 2, blocks: [{
          id: 'maneuver-1', timelineRow: 2, taskType: 'maneuver', label: '機動',
          anchorStartMinute: 8 * 60, plannedStartMinute: 8 * 60, plannedEndMinute: 11 * 60,
          travelSeconds: 0, dwellSeconds: 0, source: 'template_bar',
        }] },
      ] as never as GeneratedSchedulePlan['timelines'];

      insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: {
          mobile: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'M1' }] },
          maneuver: { stepEnabled: true, equipmentRows: [{ id: 'b', mapCode: 'H2' }] },
        },
        selectedRoutes: [],
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: { ...SECTION_CODES, maneuver: 'V' },
      });

      assert.equal(timelines[0]!.blocks.find((b) => b.id === 'standby-1')!.yardFacilityLabel, 'M1');
      assert.equal(timelines[1]!.blocks.find((b) => b.id === 'maneuver-1')!.yardFacilityLabel, 'H2');
    });

    it('機動沒有設定停車格就排不進去，不會偷停待命的格子', () => {
      const timelines = [{ row: 1, blocks: [{
        id: 'maneuver-1', timelineRow: 1, taskType: 'maneuver', label: '機動',
        anchorStartMinute: 8 * 60, plannedStartMinute: 8 * 60, plannedEndMinute: 11 * 60,
        travelSeconds: 0, dwellSeconds: 0, source: 'template_bar',
      }] }] as never as GeneratedSchedulePlan['timelines'];

      insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: { mobile: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'M1' }] } },
        selectedRoutes: [],
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });

      assert.equal(timelines[0]!.blocks.find((b) => b.id === 'maneuver-1')!.yardFacilityLabel, undefined);
    });
  });

  describe('待命停在正線停靠站：真的把那一格佔住', () => {
    function topology(): PointTopology {
      return {
        ...emptyPointTopology(),
        nodes: [
          { id: 'n-t3', kind: 'docking', label: 'T3上行', stationId: 'station_t3', x: 0, y: 0, color: '#111' },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#222' },
        ],
        edges: [edge('n-t3', 'M1', 60), edge('M1', 'n-t3', 60)],
      };
    }
    // 待命可以掛「T3上行」這個停靠站
    const BODY = {
      mobile: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'T3上行' }] },
    };

    it('待命掛到停靠站時，會寫上 yardFacilityStationId 供站位佔用表使用', () => {
      const timelines = [{
        row: 1,
        blocks: [{
          id: 'standby-1', timelineRow: 1, taskType: 'standby', label: '待命',
          anchorStartMinute: 8 * 60, plannedStartMinute: 8 * 60, plannedEndMinute: 11 * 60,
          travelSeconds: 0, dwellSeconds: 0, source: 'template_bar',
        }],
      }] as never as GeneratedSchedulePlan['timelines'];

      insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: BODY,
        selectedRoutes: [],
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });

      const standby = timelines[0]!.blocks.find((b) => b.id === 'standby-1')!;
      assert.equal(standby.yardFacilityLabel, 'T3上行');
      assert.equal(
        standby.yardFacilityStationId, 'station_t3',
        '停在停靠站要記下 stationId——站位佔用表靠它才知道那一格被佔走',
      );
    });

    it('停在設施格時不寫 stationId——設施格不佔正線站位', () => {
      const BODY_FACILITY = {
        mobile: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'M1' }] },
      };
      const timelines = [{
        row: 1,
        blocks: [{
          id: 'standby-1', timelineRow: 1, taskType: 'standby', label: '待命',
          anchorStartMinute: 8 * 60, plannedStartMinute: 8 * 60, plannedEndMinute: 11 * 60,
          travelSeconds: 0, dwellSeconds: 0, source: 'template_bar',
        }],
      }] as never as GeneratedSchedulePlan['timelines'];

      insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: BODY_FACILITY,
        selectedRoutes: [],
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });

      const standby = timelines[0]!.blocks.find((b) => b.id === 'standby-1')!;
      assert.equal(standby.yardFacilityLabel, 'M1');
      assert.equal(standby.yardFacilityStationId, undefined);
    });
  });

  describe('待命挑地點：設施優先，停靠站要真的沒有載客班次要用', () => {
    function topology(): PointTopology {
      return {
        ...emptyPointTopology(),
        nodes: [
          { id: 'n-t3', kind: 'docking', label: 'T3上行', stationId: 'station_t3', x: 0, y: 0, color: '#111' },
          { id: 'n-a', kind: 'docking', label: 'A站', stationId: 'station_a', x: 0, y: 0, color: '#111' },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#222' },
        ],
        edges: [edge('n-t3', 'M1', 60), edge('M1', 'n-t3', 60), edge('n-a', 'n-t3', 60)],
      };
    }

    const ROUTES = [
      {
        routeId: 'at3',
        routeCode: 'AT3',
        routeName: 'A>T3',
        stationIds: ['station_a', 'station_t3'],
        // 站位佔用是從各站到離站時刻推出來的，stationDwells 空的話一個佔用都不會產生
        stationDwells: [
          { stationId: 'station_a', stationName: 'A站', dwellSeconds: 0 },
          { stationId: 'station_t3', stationName: 'T3上行', dwellSeconds: 0 },
        ],
        minTravelTimeSeconds: 600,
        avgTravelTimeSeconds: 600,
        dwellSlackSeconds: 0,
        switchBufferAfterSeconds: 0,
      },
    ] as never as Parameters<typeof insertMaintenanceTransferCards>[0]['selectedRoutes'];

    /** 第 1 列一段待命 08:00–11:00；第 2 列一段載客，末站 station_t3 */
    function planWith(paxStartMinute: number, body: unknown) {
      const timelines = [
        {
          row: 1,
          blocks: [{
            id: 'standby-1', timelineRow: 1, taskType: 'standby', label: '待命',
            anchorStartMinute: 8 * 60, plannedStartMinute: 8 * 60, plannedEndMinute: 11 * 60,
            travelSeconds: 0, dwellSeconds: 0, source: 'template_bar',
          }],
        },
        {
          row: 2,
          blocks: [{
            id: 'pax-2', timelineRow: 2, taskType: 'passenger', label: 'AT3', routeId: 'at3',
            anchorStartMinute: paxStartMinute, plannedStartMinute: paxStartMinute,
            plannedEndMinute: paxStartMinute + 10,
            travelSeconds: 600, dwellSeconds: 0, source: 'template_bar',
          }],
        },
      ] as never as GeneratedSchedulePlan['timelines'];
      insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: body as Record<string, unknown>,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });
      return timelines[0]!.blocks.find((b) => b.id === 'standby-1')!;
    }

    it('設施與停靠站都可用時選設施——壓住正線一格要付營運代價，移動幾分鐘進設施便宜得多', () => {
      const standby = planWith(
        15 * 60, // 載客在待命時段之外，兩個候選都空
        { mobile: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'T3上行' }, { id: 'b', mapCode: 'M1' }] } },
      );
      assert.equal(
        standby.yardFacilityLabel, 'M1',
        '停靠站移動成本 0（車就停在那）必勝任何設施，所以要先分層再比成本',
      );
      assert.equal(standby.yardFacilityStationId, undefined);
    });

    it('停靠站在待命時段內有別列車的載客班次要用 → 不選它', () => {
      const standby = planWith(
        9 * 60, // 載客 09:00 落在待命 08:00–11:00 之內，末站就是 station_t3
        { mobile: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'T3上行' }] } },
      );
      assert.equal(
        standby.yardFacilityStationId, undefined,
        '只查整備卡自己的設施預約表，載客班次在待命眼中永遠不存在，會直接壓上去撞車',
      );
      assert.equal(standby.yardFacilityUnavailable, true, '沒地方停要標示出來，不能靜靜地不掛設施');
    });

    it('同一個停靠站沒有別列車要用時照樣可以停', () => {
      const standby = planWith(
        15 * 60,
        { mobile: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'T3上行' }] } },
      );
      assert.equal(standby.yardFacilityStationId, 'station_t3');
    });
  });

  describe('三段共用一份設施佔用表：不同種卡不會撞用同一台設施', () => {
    /**
     * 單一設施 M1 同時是「保養」入廠目的地，也是另一列車出廠的起點——
     * 用來確認入廠、出廠共用的是同一份 bookings，不是各自獨立、互相看不見。
     */
    function topology(): PointTopology {
      return {
        ...emptyPointTopology(),
        nodes: [
          {
            id: 'n-a',
            kind: 'docking',
            label: 'A',
            stationId: 'station_a',
            x: 0,
            y: 0,
            color: '#111111',
          },
          {
            id: 'n-b',
            kind: 'docking',
            label: 'B',
            stationId: 'station_b',
            x: 0,
            y: 0,
            color: '#111111',
          },
          { id: 'M1', kind: 'facility', label: 'M1', x: 0, y: 0, color: '#222222' },
        ],
        edges: [edge('n-a', 'M1', 60), edge('M1', 'n-b', 60)],
      };
    }

    const BODY = {
      maintenance: { stepEnabled: true, equipmentRows: [{ id: 'r1', mapCode: 'M1' }] },
    };

    const ROUTES = [
      {
        routeId: 'a-in',
        routeCode: 'AI',
        stationIds: ['station_x', 'station_a'],
      },
      {
        routeId: 'b-out',
        routeCode: 'BO',
        stationIds: ['station_b', 'station_y'],
      },
    ] as never as Parameters<typeof insertMaintenanceTransferCards>[0]['selectedRoutes'];

    it('日循環：當日最後一段整備的「下一段」，是同一台車隔天的第一段載客', () => {
      // 整備排在當日尾巴（22:00–24:00），當日之內後面沒有任何載客——
      // 但班表是一天無限重複的，它要銜接的是隔天 00:10 那一段載客。
      // 線性看待會直接放棄、整備沒有出廠卡，車等於憑空離開整備廠。
      const timelines = [
        {
          row: 1,
          blocks: [
            {
              id: 'pax-head',
              timelineRow: 1,
              taskType: 'passenger',
              label: 'BO',
              routeId: 'b-out',
              anchorStartMinute: 10,
              plannedStartMinute: 10,
              plannedEndMinute: 40,
              travelSeconds: 1800,
              dwellSeconds: 0,
              source: 'template_bar',
            },
            {
              id: 'yard-tail',
              timelineRow: 1,
              taskType: 'servicing',
              label: '保養',
              anchorStartMinute: 22 * 60,
              plannedStartMinute: 22 * 60,
              plannedEndMinute: 24 * 60,
              travelSeconds: 0,
              dwellSeconds: 0,
              source: 'template_bar',
            },
          ],
        },
      ] as never as GeneratedSchedulePlan['timelines'];

      insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: BODY,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });

      const exitCard = timelines[0]!.blocks.find((b) => b.source === 'yard_exit_move');
      assert.ok(exitCard, '繞過午夜也要排得出出廠卡');
      // M1→B 要 60 秒；貼齊隔天 00:10 發車 → 卡片落在 24:09 - 24:10（＝隔天 00:09–00:10）
      assert.equal(exitCard.plannedEndMinute, 24 * 60 + 10, '結束時刻＝隔天首段發車（+1440）');
      assert.equal(exitCard.plannedStartMinute, 24 * 60 + 9);
      assert.equal(
        timelines[0]!.blocks.find((b) => b.id === 'yard-tail')!.plannedEndMinute,
        24 * 60,
        '整備結束時刻不動——出廠卡排在它後面，沒有吃到尾巴',
      );
    });

    it('日循環：緊鄰的同類型整備跨午夜相接時，是同一段停留，設施要沿用同一台', () => {
      // 保養 20:00–24:00 接 00:00–06:00：日循環上這兩段是相接的同一段停留，
      // 車不會在午夜換格子。線性看待會把後者當成獨立的一段、另外找一台設施，
      // 只有一台 M1 時就會誤報「沒地方停」。
      const timelines = [
        {
          row: 1,
          blocks: [
            {
              id: 'yard-head',
              timelineRow: 1,
              taskType: 'servicing',
              label: '保養',
              anchorStartMinute: 0,
              plannedStartMinute: 0,
              plannedEndMinute: 6 * 60,
              travelSeconds: 0,
              dwellSeconds: 0,
              source: 'template_bar',
            },
            {
              id: 'yard-tail',
              timelineRow: 1,
              taskType: 'servicing',
              label: '保養',
              anchorStartMinute: 20 * 60,
              plannedStartMinute: 20 * 60,
              plannedEndMinute: 24 * 60,
              travelSeconds: 0,
              dwellSeconds: 0,
              source: 'template_bar',
            },
          ],
        },
      ] as never as GeneratedSchedulePlan['timelines'];

      const result = insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: BODY,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });

      const head = timelines[0]!.blocks.find((b) => b.id === 'yard-head')!;
      const tail = timelines[0]!.blocks.find((b) => b.id === 'yard-tail')!;
      assert.equal(head.yardFacilityLabel, 'M1');
      assert.equal(tail.yardFacilityLabel, 'M1', '跨午夜的同一段停留必須是同一台設施');
      assert.ok(!head.yardFacilityUnavailable, '不得誤報沒地方停');
      assert.ok(!tail.yardFacilityUnavailable);
      assert.equal(result.facilityUnavailable.length, 0);
    });

    it('沒排出任何移動卡的整備任務，也要補一台設施；一台都不空才標記為無可用設施', () => {
      // 兩列車的保養完全同時段，只有一台 M1——第一列拿到，第二列沒地方停。
      // 兩列都沒有前後的載客可回溯，所以三段規則都不會插任何移動卡：
      // 舊版會讓兩列都靜靜地沒有設施、也沒有任何警告，畫面上看不出問題。
      const yardOnlyRow = (row: number) => ({
        row,
        blocks: [
          {
            id: `yard-${row}`,
            timelineRow: row,
            taskType: 'servicing',
            label: '保養',
            anchorStartMinute: 10 * 60,
            plannedStartMinute: 10 * 60,
            plannedEndMinute: 12 * 60,
            travelSeconds: 0,
            dwellSeconds: 0,
            source: 'template_bar',
          },
        ],
      });
      const timelines = [yardOnlyRow(1), yardOnlyRow(2)] as never as GeneratedSchedulePlan['timelines'];

      const result = insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: BODY,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });

      assert.equal(result.inserted, 0, '這個情境本來就不會有移動卡');
      const first = timelines[0]!.blocks[0]!;
      const second = timelines[1]!.blocks[0]!;
      assert.equal(first.yardFacilityLabel, 'M1', '沒有移動卡也要補上設施');
      assert.ok(!first.yardFacilityUnavailable);
      assert.equal(second.yardFacilityLabel, undefined, '只有一台 M1，第二列沒地方停');
      assert.equal(second.yardFacilityUnavailable, true, '沒地方停必須標記出來，不能靜默');

      assert.equal(result.facilityUnavailable.length, 1);
      assert.equal(result.facilityUnavailable[0]!.blockId, 'yard-2', '要帶 blockId 才能把警告掛回那張卡');
      assert.equal(result.facilityUnavailable[0]!.facilityCount, 1);
      assert.match(result.facilityUnavailable[0]!.reason, /沒地方停/);
    });

    it('入廠卡的「設施空不空」檢查窗，必須涵蓋整段整備時長，不是只有抵達前那一小段', () => {
      // 回歸測試：舊版檢查的是 [抵達, 原訂整備開始] 那一小段、佔用的卻是整段，
      // 兩個窗口對不上——別列車早就訂走整段的 M1，第二列還是會被判定成空的，
      // 於是兩台車同時被排進同一格保養位（真實資料上抓到 35 組這種重疊）。
      //
      // 第 1 列：正線 09:59 結束 → 10:00 抵達 M1，保養 10:30–12:00（佔 M1 到 12:00）
      // 第 2 列：正線 08:59 結束 → 09:00 抵達 M1，保養 09:30–11:00
      //   舊版檢查窗 [09:00, 09:30] 跟第 1 列的 [10:00, 12:00] 不重疊 → 誤判為可用
      //   新版檢查窗 [09:00, 11:00] 跟第 1 列重疊 → 正確擋下
      const yardRow = (row: number, paxEnd: number, yardStart: number, yardEnd: number) => ({
        row,
        blocks: [
          {
            id: `pax-${row}`,
            timelineRow: row,
            taskType: 'passenger',
            label: 'AI',
            routeId: 'a-in',
            anchorStartMinute: paxEnd - 30,
            plannedStartMinute: paxEnd - 30,
            plannedEndMinute: paxEnd,
            travelSeconds: 1800,
            dwellSeconds: 0,
            source: 'template_bar',
          },
          {
            id: `yard-${row}`,
            timelineRow: row,
            taskType: 'servicing',
            label: '保養',
            anchorStartMinute: yardStart,
            plannedStartMinute: yardStart,
            plannedEndMinute: yardEnd,
            travelSeconds: 0,
            dwellSeconds: 0,
            source: 'template_bar',
          },
        ],
      });

      const timelines = [
        yardRow(1, 9 * 60 + 59, 10 * 60 + 30, 12 * 60),
        yardRow(2, 8 * 60 + 59, 9 * 60 + 30, 11 * 60),
      ] as never as GeneratedSchedulePlan['timelines'];

      const result = insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: BODY,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });

      const row1Yard = timelines[0]!.blocks.find((b) => b.id === 'yard-1')!;
      const row2Yard = timelines[1]!.blocks.find((b) => b.id === 'yard-2')!;
      // 只有一台 M1，兩列的保養時段重疊 → 只能有一列拿到
      const assigned = [row1Yard.yardFacilityLabel, row2Yard.yardFacilityLabel]
        .filter((x) => x != null);
      assert.equal(assigned.length, 1, '同一格 M1 不得同時指派給兩列車');
      assert.ok(result.skipped.some((s) => /被別列車佔著/.test(s.reason)));
    });

    it('入廠卡先佔走 M1，出廠卡在同一時段就排不進同一台設施', () => {
      const timelines: GeneratedSchedulePlan['timelines'] = [
        {
          row: 1,
          blocks: [
            {
              id: 'pax-in',
              timelineRow: 1,
              taskType: 'passenger',
              label: 'AI',
              routeId: 'a-in',
              anchorStartMinute: 0,
              plannedStartMinute: 0,
              plannedEndMinute: 10,
              travelSeconds: 600,
              dwellSeconds: 0,
              source: 'template_bar',
            },
            {
              id: 'yard-1',
              timelineRow: 1,
              taskType: 'servicing',
              label: '保養',
              anchorStartMinute: 11,
              plannedStartMinute: 11,
              plannedEndMinute: 12,
              travelSeconds: 0,
              dwellSeconds: 0,
              source: 'template_bar',
            },
          ],
        },
        {
          row: 2,
          blocks: [
            {
              id: 'yard-2',
              timelineRow: 2,
              taskType: 'servicing',
              label: '保養',
              anchorStartMinute: 0,
              plannedStartMinute: 0,
              plannedEndMinute: 11,
              travelSeconds: 0,
              dwellSeconds: 0,
              source: 'template_bar',
            },
            {
              id: 'pax-out',
              timelineRow: 2,
              taskType: 'passenger',
              label: 'BO',
              routeId: 'b-out',
              anchorStartMinute: 12,
              plannedStartMinute: 12,
              plannedEndMinute: 20,
              travelSeconds: 480,
              dwellSeconds: 0,
              source: 'entry_service',
            },
          ],
        },
      ] as never as GeneratedSchedulePlan['timelines'];

      const result = insertMaintenanceTransferCards({
        timelines,
        topology: topology(),
        maintenanceBody: BODY,
        selectedRoutes: ROUTES,
        minimumRecoveryTimeSeconds: 0,
        collisionProtectionSeconds: 0,
        sectionCodes: SECTION_CODES,
      });

      // 兩列都想用 M1、時段重疊（入廠 09~10 分，出廠也貼著 11~12 分附近）——
      // 只有先搶到的一張能成立，另一張要嘛排不進去、要嘛用不同時段。
      const moCard = timelines[1]!.blocks.find((b) => b.source === 'yard_exit_move');
      const miCard = timelines[0]!.blocks.find((b) => b.source === 'yard_entry_move');
      // 至少要有一張卡成立（驗證的是兩種卡看得到同一份佔用表，不是誰輸誰贏）
      assert.ok(moCard || miCard || result.skipped.length > 0);
      if (moCard && miCard) {
        // 若兩張都排進去了，M1 的佔用時段不能重疊
        const miStart = minuteToSecond(miCard.plannedStartMinute);
        const miEnd = minuteToSecond(miCard.plannedEndMinute);
        const moStart = minuteToSecond(moCard.plannedStartMinute);
        const moEnd = minuteToSecond(moCard.plannedEndMinute);
        const overlap = miStart < moEnd - 1e-9 && moStart < miEnd - 1e-9;
        assert.equal(overlap, false, 'MI／MO 共用同一份設施佔用表，不得讓 M1 時段重疊');
      }
    });
  });
});

function minuteToSecond(minute: number): number {
  return minute * 60;
}

describe('同場區兩台車同時互換格子：改成各自留在原格', () => {
  const block = (id: string, row: number, taskType: string, start: number, end: number) => ({
    id, timelineRow: row, taskType, label: taskType, anchorStartMinute: start, plannedStartMinute: start,
    plannedEndMinute: end, travelSeconds: 0, dwellSeconds: 0, source: 'template_bar',
  });
  it('A 充電轉待命、B 待命轉充電同一刻發生：兩段後一段各自留在前一段的格子', () => {
    const topology: PointTopology = {
      ...emptyPointTopology(),
      nodes: [
        { id: 'E1', kind: 'facility', label: 'E1', x: 0, y: 0, color: '#222' },
        { id: 'E2', kind: 'facility', label: 'E2', x: 0, y: 0, color: '#222' },
        { id: 'G', kind: 'waypoint', label: 'G', x: 0, y: 0, color: '#111' },
      ],
      edges: [edge('E1', 'G', 30), edge('G', 'E1', 30), edge('E2', 'G', 30), edge('G', 'E2', 30)],
    } as PointTopology;
    const timelines = [
      { row: 1, blocks: [block('c1', 1, 'charging', 600, 720), block('s1', 1, 'standby', 720, 840)] },
      { row: 2, blocks: [block('s2', 2, 'standby', 600, 720), block('c2', 2, 'charging', 720, 840)] },
    ] as never as GeneratedSchedulePlan['timelines'];
    insertMaintenanceTransferCards({
      timelines, topology,
      maintenanceBody: {
        charging: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'E1' }, { id: 'b', mapCode: 'E2' }] },
        mobile: { stepEnabled: true, equipmentRows: [{ id: 'c', mapCode: 'E1' }, { id: 'd', mapCode: 'E2' }] },
      },
      selectedRoutes: [], minimumRecoveryTimeSeconds: 0, collisionProtectionSeconds: 30,
      sectionCodes: SECTION_CODES, decideOnly: true,
      areas: [{ id: 'e-zone', facilities: [{ id: 'E1', type: 'Facility' }, { id: 'E2', type: 'Facility' }, { id: 'G', type: 'DockingPoint' }] }] as never,
    });
    const at = (id: string) => timelines.flatMap((t) => t.blocks).find((b) => b.id === id)!.yardFacilityLabel;
    assert.equal(at('s1'), at('c1'), '時間線 1 待命留在充電那一格');
    assert.equal(at('c2'), at('s2'), '時間線 2 充電留在待命那一格');
    assert.notEqual(at('c1'), at('c2'));
  });
});

describe('同場區接力換格（2026-11-19 午夜充電洗車區）', () => {
  const block = (id: string, row: number, taskType: string, start: number, end: number) => ({
    id, timelineRow: row, taskType, label: taskType, anchorStartMinute: start, plannedStartMinute: start,
    plannedEndMinute: end, travelSeconds: 0, dwellSeconds: 0, source: 'template_bar',
  });
  /** E1～E3 掛在同一個分區、分區入口 G；格位都經 G 進出，各 50 秒 */
  const zoneTopology = {
    ...emptyPointTopology(),
    nodes: [
      { id: 'E1', kind: 'facility', label: 'E1', x: 0, y: 0, color: '#222' },
      { id: 'E2', kind: 'facility', label: 'E2', x: 0, y: 0, color: '#222' },
      { id: 'E3', kind: 'facility', label: 'E3', x: 0, y: 0, color: '#222' },
      { id: 'G', kind: 'waypoint', label: 'G', x: 0, y: 0, color: '#111' },
    ],
    edges: ['E1', 'E2', 'E3'].flatMap((slot) => [edge(slot, 'G', 50), edge('G', slot, 50)]),
  } as PointTopology;
  const zoneAreas = [{
    id: 'e-area',
    facilities: [
      { id: 'zone-e', type: 'Facility', parameters: { zonePartitionEntranceId: 'G' } },
      { id: 'G', type: 'Facility', parameters: {} },
      ...['E1', 'E2', 'E3'].map((id) => ({ id, type: 'Facility', parameters: { parentZoneId: 'zone-e' } })),
    ],
  }] as never;
  const maintenanceBody = {
    charging: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'E1' }, { id: 'b', mapCode: 'E2' }, { id: 'c', mapCode: 'E3' }] },
    mobile: { stepEnabled: true, equipmentRows: [{ id: 'd', mapCode: 'E1' }, { id: 'e', mapCode: 'E2' }, { id: 'f', mapCode: 'E3' }] },
  };

  it('前一台還沒走、後一台就挑了它的格子：前一台留在原格，後一台改去空格', () => {
    // 時間線 1 先挑到 E1 充電；時間線 2 的充電 12:00 開始，E1 那一刻剛好空出來，照清單順序也挑 E1；
    // 時間線 1 充完電要待命，E1 已被訂走只好換到 E2——一條「進 E1、E1 換 E2」的接力。
    const timelines = [
      { row: 1, blocks: [block('c1', 1, 'charging', 600, 720), block('s1', 1, 'standby', 720, 900)] },
      { row: 2, blocks: [block('c2', 2, 'charging', 720, 840)] },
    ] as never as GeneratedSchedulePlan['timelines'];
    insertMaintenanceTransferCards({
      timelines, topology: zoneTopology, maintenanceBody,
      selectedRoutes: [], minimumRecoveryTimeSeconds: 0, collisionProtectionSeconds: 30,
      sectionCodes: SECTION_CODES, decideOnly: true, areas: zoneAreas,
    });
    const at = (id: string) => timelines.flatMap((t) => t.blocks).find((b) => b.id === id)!.yardFacilityLabel;
    assert.equal(at('s1'), at('c1'), '時間線 1 待命留在充電那一格，不換格');
    assert.notEqual(at('c2'), at('c1'), '時間線 2 改去別的空格');
  });
});

describe('場區格位交接要等前一台開出入口點（2026-11-21 午夜充電洗車區）', () => {
  /** N2W、S2 ─50s─ 入口點 G ─50s─ E1；E1 是分區裡唯一的格位，進出都經過 G */
  const topology = {
    ...emptyPointTopology(),
    nodes: [
      { id: 'n-n2w', kind: 'docking', label: 'N2W', stationId: 'station_n2w', x: 0, y: 0, color: '#111' },
      { id: 'n-s2', kind: 'docking', label: 'S2', stationId: 'station_s2', x: 0, y: 0, color: '#111' },
      { id: 'G', kind: 'waypoint', label: 'G', x: 0, y: 0, color: '#111' },
      { id: 'E1', kind: 'facility', label: 'E1', x: 0, y: 0, color: '#222' },
    ],
    edges: [edge('n-n2w', 'G', 50), edge('G', 'n-n2w', 50), edge('n-s2', 'G', 50), edge('G', 'n-s2', 50), edge('G', 'E1', 50), edge('E1', 'G', 50)],
  } as PointTopology;
  const areas = [{
    id: 'e-area',
    facilities: [
      { id: 'zone-e', type: 'Facility', parameters: { zonePartitionEntranceId: 'G' } },
      { id: 'G', type: 'Facility', parameters: {} },
      { id: 'E1', type: 'Facility', parameters: { parentZoneId: 'zone-e' } },
    ],
  }] as never;
  const routes = [
    {
      routeId: 'as', routeCode: 'AS', routeName: 'A>S2', stationIds: ['station_a', 'station_s2'], stationDwells: [],
      minTravelTimeSeconds: 300, avgTravelTimeSeconds: 300, dwellSlackSeconds: 0, switchBufferAfterSeconds: 0,
    },
    {
      routeId: 'na', routeCode: 'NA', routeName: 'N2W>A', stationIds: ['station_n2w', 'station_a'], stationDwells: [],
      minTravelTimeSeconds: 300, avgTravelTimeSeconds: 300, dwellSlackSeconds: 0, switchBufferAfterSeconds: 0,
    },
  ] as never as Parameters<typeof insertMaintenanceTransferCards>[0]['selectedRoutes'];
  const block = (id: string, row: number, taskType: string, start: number, end: number, routeId?: string) => ({
    id, timelineRow: row, taskType, label: taskType, routeId, anchorStartMinute: start, plannedStartMinute: start,
    plannedEndMinute: end, travelSeconds: taskType === 'passenger' ? 300 : 0, dwellSeconds: 0, source: 'template_bar',
  });

  it('從正線進來的車晚一點進廠，不在前一台還在格子裡時就開到入口點', () => {
    // 時間線 1 在 E1 充電到 12:00，12:02 從 N2W 發車；時間線 2 11:55 跑完正線到 S2，12:00 起在 E1 充電。
    // 充電需要 60 分鐘，排了 90 分鐘：開頭可以讓出一點。
    const timelines = [
      { row: 1, blocks: [block('c1', 1, 'charging', 600, 720), block('p1', 1, 'passenger', 722, 727, 'na')] },
      { row: 2, blocks: [block('p2', 2, 'passenger', 710, 715, 'as'), { ...block('c2', 2, 'charging', 720, 810), requiredChargingSeconds: 3600 }] },
    ] as never as GeneratedSchedulePlan['timelines'];
    const result = insertMaintenanceTransferCards({
      timelines, topology, areas,
      maintenanceBody: { charging: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'E1' }] } },
      selectedRoutes: routes, minimumRecoveryTimeSeconds: 0, collisionProtectionSeconds: 30,
      sectionCodes: SECTION_CODES,
      maintenanceEntrySlackBySection: { charging: 600, preTrip: 600, mobile: 600, carWash: 600, maintenance: 600 },
    });
    const blocks = timelines.flatMap((t) => t.blocks);
    const exit = blocks.find((b) => b.timelineRow === 1 && b.source === 'yard_exit_move')!;
    const entry = blocks.find((b) => b.timelineRow === 2 && b.source === 'yard_entry_move')!;
    assert.ok(exit, '時間線 1 要有出場卡');
    assert.ok(entry, `時間線 2 要有入廠卡：${JSON.stringify(result.skipped)}`);
    const leaveSecond = exit.plannedStartMinute * 60;
    const arriveSecond = entry.plannedEndMinute * 60;
    // 前一台 E1 → G 要 50 秒、後一台 G → E1 要 50 秒，再加 30 秒碰撞保護
    assert.ok(
      arriveSecond >= leaveSecond + 50 + 50 + 30 - 1e-6,
      `後一台 ${arriveSecond} 秒到 E1，前一台 ${leaveSecond} 秒才離開，入口點會互卡`,
    );
    const charge = blocks.find((b) => b.id === 'c2')!;
    assert.ok(charge.plannedStartMinute * 60 >= arriveSecond - 1e-6, '充電跟著晚開始');
    assert.equal(charge.plannedEndMinute, 810, '充電結束不動');
  });
});

describe('一般待命讓位給機動（2026-11-29 運用 5 待命拿走 H1，運用 11 機動無處可停）', () => {
  const block = (id: string, row: number, taskType: string, start: number, end: number) => ({
    id, timelineRow: row, taskType, label: taskType, anchorStartMinute: start, plannedStartMinute: start,
    plannedEndMinute: end, travelSeconds: 0, dwellSeconds: 0, source: 'template_bar',
  });
  const topology = {
    ...emptyPointTopology(),
    nodes: [
      { id: 'H1', kind: 'facility', label: 'H1', x: 0, y: 0, color: '#222' },
      { id: 'H2', kind: 'facility', label: 'H2', x: 0, y: 0, color: '#222' },
      { id: 'G', kind: 'waypoint', label: 'G', x: 0, y: 0, color: '#111' },
    ],
    edges: ['H1', 'H2'].flatMap((slot) => [edge(slot, 'G', 30), edge('G', slot, 30)]),
  } as PointTopology;

  it('待命 H1／H2 都能停、機動只能停 H1：待命去 H2，機動拿到 H1', () => {
    const timelines = [
      { row: 1, blocks: [block('s1', 1, 'standby', 8 * 60, 12 * 60)] },
      { row: 2, blocks: [block('f2', 2, 'maneuver', 8 * 60, 12 * 60)] },
    ] as never as GeneratedSchedulePlan['timelines'];
    insertMaintenanceTransferCards({
      timelines, topology,
      maintenanceBody: {
        mobile: { stepEnabled: true, equipmentRows: [{ id: 'a', mapCode: 'H1' }, { id: 'b', mapCode: 'H2' }] },
        maneuver: { stepEnabled: true, equipmentRows: [{ id: 'c', mapCode: 'H1' }] },
      },
      selectedRoutes: [], minimumRecoveryTimeSeconds: 0, collisionProtectionSeconds: 30,
      sectionCodes: { ...SECTION_CODES, maneuver: 'F' }, decideOnly: true,
    });
    const at = (id: string) => timelines.flatMap((t) => t.blocks).find((b) => b.id === id)!.yardFacilityLabel;
    assert.equal(at('f2'), 'H1');
    assert.equal(at('s1'), 'H2');
  });
});
