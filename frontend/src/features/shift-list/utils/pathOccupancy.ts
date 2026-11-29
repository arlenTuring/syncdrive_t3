import type { PointTopology, PointTopologyEdge } from '../../map-editor/types/pointTopology';
import type { ShiftScheduleSelectedRoute } from '../types/create';
import { buildBlockStationDepartures, resolveRouteForBlock } from './buildBlockStationDepartures';
import { edgeHasTravelTime, edgeSeconds, findTopologyPath } from './findTopologyPath';
import { occupancyGapSeconds, traversalOvertakes } from './junctionShift';
import type { GeneratedScheduleBlock, GeneratedScheduleTimeline } from './schedule-engine/types';
import { minuteToSecond } from './schedule-engine/types';
import { isStandbyLikeTaskType } from '../../time-templates/types/editor';

/**
 * 路徑佔用：整條行駛路徑的時間可行性
 * ==================================
 *
 * 一台車在路網上走的每一步都佔用實體空間：經過或停在一個節點，沿一段有方向的路段開。
 * 載客班次、出入場、整備轉場這些卡片各自排時刻，但它們走的是同一張路網——只檢查
 * 「格位」「第一個轉折點」「終點站位」不夠，中途經過的月台、共用的路段都可能撞上。
 *
 * 2026-11-08 實測：出場移動 D1 → NW下發1（22:00:30 出發）在 22:01:30 經過 T3上行，
 * 同一刻別列車的 ST2159 剛開進 T3上行、停 40 秒到 22:02:10 才發車。排卡時只看了
 * 「整備調度入口點」那一個轉折點，模擬器照實際行駛只能在月台外等，晚到 41 秒。
 *
 * 這裡把每張卡展開成「軌跡」，再用三條約束判定兩台不同的車會不會撞上：
 *
 * 1. <strong>節點</strong>：兩台車在同一個節點的佔用區間（經過＝一瞬間，停靠＝到站到離站）
 *    至少要差開緩衝（2 × 碰撞保護，跟轉折點、站位同一個數字）。
 * 2. <strong>同向不超車</strong>：兩台車走同一段有方向的路段，誰先進就必須誰先出。
 *    後進先出代表後車要穿過前車，實體上不可能。
 * 3. <strong>對向不對開</strong>：同一對節點兩個方向都有人走（場區聯絡線），
 *    兩台車的通過區間不能重疊——那是同一條軌道，對頭開必定互卡。
 *
 * 只比較<strong>至少一方是移動卡</strong>的配對：載客班次彼此之間的站位與班距，已經由
 * 站位碰撞與班距求解處理，這裡補的是移動卡穿過正線的那一塊。
 */

/**
 * passenger＝載客班次；move＝移動卡；stay＝停在正線月台不動（月台待命、機動、站上待命的暫停）。
 * stay 只跟移動卡比：載客班次之間、載客與月台待命之間由站位碰撞處理。
 */
export type TrajectoryKind = 'passenger' | 'move' | 'stay';

export type TrajectoryVisit = {
  nodeId: string;
  nodeLabel: string;
  /** 到達這個節點的時刻（秒，跟卡片同一個時間軸） */
  arriveSecond: number;
  /** 離開這個節點的時刻（秒）；經過不停＝arriveSecond */
  departSecond: number;
  /** 這個節點是月台（停靠點）：有一方在這裡停就套站位規則（見 junctionShift.occupancyGapSeconds） */
  berth?: boolean;
  /** 這個節點是場區格位（路網上的設施點）：格位與入口點之間的路段屬於共用進出道，見 {@link yardAisleOf} */
  yardSlot?: boolean;
};

export type VehicleTrajectory = {
  blockId: string;
  timelineRow: number;
  kind: TrajectoryKind;
  /** 給訊息用：班次代號或卡片標籤 */
  label: string;
  visits: TrajectoryVisit[];
};

export type PathConflictKind = 'node' | 'overtake' | 'head-on';

export type PathConflict = {
  kind: PathConflictKind;
  /** 移動卡那一方（兩方都是移動卡時取時間線較小的） */
  mine: VehicleTrajectory;
  other: VehicleTrajectory;
  /** node：衝突節點；overtake／head-on：路段起點 */
  nodeId: string;
  nodeLabel: string;
  /** overtake／head-on：路段終點 */
  toNodeId?: string;
  toNodeLabel?: string;
  /** mine 在衝突處的時刻（秒） */
  mineSecond: number;
  otherSecond: number;
  /** overtake／head-on：兩方離開這段路的時刻（秒，other 已對齊到 mine 的那一天） */
  mineExitSecond?: number;
  otherExitSecond?: number;
  /** head-on：發生在場區共用進出道（入口點 ↔ 不同格位），nodeId 是入口點 */
  aisle?: boolean;
  /** node：兩段佔用之間的間隔（秒，負數＝重疊） */
  gapSeconds?: number;
  /** node：這個點要求的間隔（月台有一方停靠＝兩倍碰撞保護，其餘＝碰撞保護） */
  requiredGapSeconds?: number;
};

const DAY_SECONDS = 24 * 60 * 60;

type TopologyIndex = {
  labelById: Map<string, string>;
  nodeIdByLabel: Map<string, string>;
  ambiguousLabels: Set<string>;
  nodeIdByStationId: Map<string, string>;
  edgeByPair: Map<string, PointTopologyEdge>;
  /** 節點 → 實體資源（以 0 秒路段相連的節點是同一處，例如 NW上停1／NW下發1 同一條月台軌道） */
  resourceOf: Map<string, string>;
  resourceLabel: Map<string, string>;
  /** 0 秒相連的點對（雙向，`from>to`） */
  zeroLinked: Set<string>;
  /** 月台（停靠點）節點 */
  berthNodes: Set<string>;
  /** 場區格位（設施）節點 */
  yardSlotNodes: Set<string>;
};

const indexCache = new WeakMap<PointTopology, TopologyIndex>();

function indexTopology(topology: PointTopology): TopologyIndex {
  const cached = indexCache.get(topology);
  if (cached) return cached;
  const labelById = new Map<string, string>();
  const nodeIdByLabel = new Map<string, string>();
  const ambiguousLabels = new Set<string>();
  const nodeIdByStationId = new Map<string, string>();
  for (const node of topology.nodes) {
    const label = (node.label ?? '').trim();
    labelById.set(node.id, label || node.id);
    if (label) {
      if (nodeIdByLabel.has(label)) ambiguousLabels.add(label);
      else nodeIdByLabel.set(label, node.id);
    }
    const stationId = node.stationId?.trim();
    if (stationId) nodeIdByStationId.set(stationId, node.id);
  }
  const edgeByPair = new Map<string, PointTopologyEdge>();
  for (const edge of topology.edges) edgeByPair.set(`${edge.fromNodeId}>${edge.toNodeId}`, edge);
  /*
   * 0 秒路段兩端是兩個停車位（例：NW上停1 與 NW下發1 很近，但各停一台）。
   * 不合併成同一資源；只記下哪些點是 0 秒相連，折返時車停在到站點、
   * 發車那一刻才走到發車點（與站位佔用模型一致）。
   */
  const zeroLinked = new Set<string>();
  for (const edge of topology.edges) {
    const zero = edgeHasTravelTime(edge) && edgeSeconds(edge, 'avg') <= 0 && edgeSeconds(edge, 'min') <= 0;
    if (!zero) continue;
    zeroLinked.add(`${edge.fromNodeId}>${edge.toNodeId}`);
    zeroLinked.add(`${edge.toNodeId}>${edge.fromNodeId}`);
  }
  const resourceOf = new Map<string, string>(topology.nodes.map((node) => [node.id, node.id]));
  const resourceLabel = new Map<string, string>(
    topology.nodes.map((node) => [node.id, labelById.get(node.id) ?? node.id]),
  );
  const berthNodes = new Set(topology.nodes.filter((node) => node.kind === 'docking').map((node) => node.id));
  const yardSlotNodes = yardSlotNodeIds(topology);
  const index = {
    labelById, nodeIdByLabel, ambiguousLabels, nodeIdByStationId, edgeByPair, resourceOf, resourceLabel, zeroLinked,
    berthNodes, yardSlotNodes,
  };
  indexCache.set(topology, index);
  return index;
}

/** 有方向的邊；路網只畫了反方向時退回反方向那條（只拿它的行駛秒數） */
function edgeBetween(index: TopologyIndex, from: string, to: string): PointTopologyEdge | null {
  return index.edgeByPair.get(`${from}>${to}`) ?? index.edgeByPair.get(`${to}>${from}`) ?? null;
}


/** 把途經節點換成實體資源，連續落在同一處的合併成一段佔用 */
function toResources(visits: TrajectoryVisit[], index: TopologyIndex): TrajectoryVisit[] {
  const out: TrajectoryVisit[] = [];
  for (const visit of visits) {
    const resource = index.resourceOf.get(visit.nodeId) ?? visit.nodeId;
    const label = index.resourceLabel.get(resource) ?? visit.nodeLabel;
    const last = out[out.length - 1];
    if (last && last.nodeId === resource) {
      last.departSecond = Math.max(last.departSecond, visit.departSecond);
      continue;
    }
    out.push({
      ...visit,
      nodeId: resource,
      nodeLabel: label,
      ...(index.berthNodes.has(resource) ? { berth: true } : {}),
      ...(index.yardSlotNodes.has(resource) ? { yardSlot: true } : {}),
    });
  }
  return out;
}

/** 節點所屬的實體資源 id（給軌跡以外的地方對照，例如設施格） */
export function resourceIdOf(topology: PointTopology, nodeId: string): string {
  return indexTopology(topology).resourceOf.get(nodeId) ?? nodeId;
}

/**
 * 一張移動卡自己那一段，在卡上記的途經節點裡的位置 [from, to]（含兩端）。
 *
 * 卡片上的 yardMoveViaLabels 記的是<strong>整趟轉場</strong>的路線（顯示用），但一趟轉場
 * 會拆成兩張連續執行的訂單：整備出廠（設施 → 入口點）＋整備入廠（入口點 → 設施）。
 * 後端（dispatch.yard-moves.ts）各自以 yardExit* 的兩端下單，模擬器各開各的那一段。
 * 照整條路線算的話，出廠卡會在 30 秒內「跑完」整趟、入廠卡又跑一次，同一次移動佔兩次。
 * 排卡、轉折點檢查、路徑檢查都要用這一段，大家看到的才是同一次移動。
 */
export function moveCardOwnSegment(
  block: GeneratedScheduleBlock,
  ids: readonly string[],
  topology: PointTopology,
): [number, number] {
  const index = indexTopology(topology);
  const outbound = block.source !== 'yard_entry_move';
  const facilityId = block.yardExitFacilityNodeId
    ?? (block as { yardEntryFacilityNodeId?: string }).yardEntryFacilityNodeId
    ?? null;
  const stationRaw = block.yardExitStationId ?? null;
  const stationNode = stationRaw
    ? index.nodeIdByStationId.get(stationRaw) ?? (index.labelById.has(stationRaw) ? stationRaw : null)
    : null;
  const ownStart = outbound ? facilityId : stationNode;
  const ownEnd = outbound ? stationNode : facilityId;
  let from = 0;
  let to = ids.length - 1;
  if (ownStart) {
    const at = ids.indexOf(ownStart);
    if (at >= 0) from = at;
  }
  if (ownEnd) {
    const at = ids.lastIndexOf(ownEnd);
    if (at > from) to = at;
  }
  return [from, to];
}

/**
 * 移動卡的軌跡：途經節點照路網平均行駛秒數從卡片開始時刻往下累加
 * （跟 collectMoveJunctionPasses 同一套時刻）。到終點後若卡片還沒結束（提早出場、
 * 到站等下一班），終點的停留延到卡片結束。
 */
export function moveTrajectory(
  block: GeneratedScheduleBlock,
  timelineRow: number,
  topology: PointTopology,
  startSecondOverride?: number,
  /** 班表裡「卡片上的設施名稱 → 節點 id」：地圖改名後用來對回舊名稱，見 {@link facilityAliases} */
  aliases?: ReadonlyMap<string, string>,
): VehicleTrajectory | null {
  const visits = moveOwnVisits(block, topology, startSecondOverride, aliases);
  if (!visits) return null;
  return {
    blockId: block.id,
    timelineRow,
    kind: 'move',
    label: block.label ?? block.id,
    visits: toResources(visits, indexTopology(topology)),
  };
}

/**
 * 移動卡自己那一段實際經過的拓樸節點（不合併成實體資源），照路段平均行駛秒數從卡片開始
 * 時刻累加。{@link moveTrajectory} 與訂單途經點都用這一份，兩邊看到的是同一條路。
 */
export function moveOwnVisits(
  block: GeneratedScheduleBlock,
  topology: PointTopology,
  startSecondOverride?: number,
  aliases?: ReadonlyMap<string, string>,
): TrajectoryVisit[] | null {
  if (block.taskType !== 'dispatch') return null;
  let labels = block.yardMoveViaLabels ?? [];
  if (labels.length < 2) return null;
  const index = indexTopology(topology);
  const resolved = resolveMoveViaNodeIds(block, topology, aliases);
  if (resolved.some((id) => id == null)) return null;
  const ids = resolved as string[];
  // 經過的點用路網現在的名字（地圖改過名，卡上記的是舊名）
  labels = ids.map((id) => index.labelById.get(id) ?? id);
  {
    const [from, to] = moveCardOwnSegment(block, ids, topology);
    if (from > 0 || to < ids.length - 1) {
      ids.splice(to + 1);
      ids.splice(0, from);
      labels = labels.slice(from, to + 1);
    }
  }
  if (ids.length < 2) return null;
  const shift = startSecondOverride == null ? 0 : startSecondOverride - minuteToSecond(block.plannedStartMinute);
  const startSecond = minuteToSecond(block.plannedStartMinute) + shift;
  const endSecond = minuteToSecond(block.plannedEndMinute) + shift;
  const visits: TrajectoryVisit[] = [];
  let instant = startSecond;
  visits.push({ nodeId: ids[0]!, nodeLabel: labels[0]!.trim(), arriveSecond: instant, departSecond: instant });
  for (let i = 1; i < ids.length; i += 1) {
    const edge = edgeBetween(index, ids[i - 1]!, ids[i]!);
    if (!edge || !edgeHasTravelTime(edge)) return null;
    // 卡片是用快排的就用快算經過時刻（見 GeneratedScheduleBlock.yardMovePace）
    instant += edgeSeconds(edge, block.yardMovePace === 'min' ? 'min' : 'avg');
    visits.push({ nodeId: ids[i]!, nodeLabel: labels[i]!.trim(), arriveSecond: instant, departSecond: instant });
  }
  const last = visits[visits.length - 1]!;
  if (endSecond > last.arriveSecond) last.departSecond = endSecond;
  return visits;
}

/**
 * 載客班次的軌跡：各站到離站時刻來自 buildBlockStationDepartures（跟站位碰撞同一套），
 * 站與站之間沿路網最短路展開中途節點，行駛秒數照各段平均秒數的比例分攤到這一段的實際行駛時間。
 */
export function passengerTrajectory(
  block: GeneratedScheduleBlock,
  timelineRow: number,
  selectedRoutes: ShiftScheduleSelectedRoute[] | null | undefined,
  topology: PointTopology,
): VehicleTrajectory | null {
  if (block.taskType !== 'passenger') return null;
  const route = resolveRouteForBlock(block, selectedRoutes);
  if (!route) return null;
  const stops = buildBlockStationDepartures(block, route);
  if (stops.length === 0) return null;
  const index = indexTopology(topology);
  const visits: TrajectoryVisit[] = [];
  for (let i = 0; i < stops.length; i += 1) {
    const stop = stops[i]!;
    const nodeId = index.nodeIdByStationId.get(stop.stationId);
    if (!nodeId) return null;
    const arrive = minuteToSecond(stop.arrivalMinute);
    const depart = minuteToSecond(stop.departureMinute);
    if (i > 0) {
      const prev = stops[i - 1]!;
      const prevNode = index.nodeIdByStationId.get(prev.stationId)!;
      const path = findTopologyPath(topology, prevNode, nodeId);
      if (path && path.edges.length > 1) {
        const leaveSecond = minuteToSecond(prev.departureMinute);
        const legSeconds = arrive - leaveSecond;
        const weights = path.edges.map((edge) => (edgeHasTravelTime(edge) ? edgeSeconds(edge, 'avg') : 0));
        const total = weights.reduce((sum, value) => sum + value, 0);
        let instant = leaveSecond;
        for (let e = 0; e < path.edges.length - 1; e += 1) {
          instant += total > 0 ? (legSeconds * weights[e]!) / total : legSeconds / path.edges.length;
          const mid = path.edges[e]!.toNodeId;
          visits.push({ nodeId: mid, nodeLabel: index.labelById.get(mid) ?? mid, arriveSecond: instant, departSecond: instant });
        }
      }
    }
    visits.push({
      nodeId,
      nodeLabel: index.labelById.get(nodeId) ?? stop.stationName,
      arriveSecond: arrive,
      departSecond: Math.max(arrive, depart),
    });
  }
  return {
    blockId: block.id,
    timelineRow,
    kind: 'passenger',
    label: block.label ?? block.id,
    visits: toResources(visits, index),
  };
}

/**
 * 班表卡片上「設施名稱 → 節點 id」的對照。卡片的途經名稱是排班當時的地圖名稱，
 * 地圖之後改名（2026-11 設施 D1～D5 改叫 H1～H5）就對不回路網；整備卡與出場卡同時記了
 * 名稱與節點 id，拿它們建對照。
 */
export function facilityAliases(timelines: GeneratedScheduleTimeline[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const timeline of timelines) {
    for (const block of timeline.blocks) {
      if (block.yardFacilityLabel && block.yardFacilityNodeId) out.set(block.yardFacilityLabel.trim(), block.yardFacilityNodeId);
      if (block.yardExitFacilityLabel && block.yardExitFacilityNodeId) {
        out.set(block.yardExitFacilityLabel.trim(), block.yardExitFacilityNodeId);
      }
    }
  }
  return out;
}

export function collectTrajectories(
  timelines: GeneratedScheduleTimeline[],
  selectedRoutes: ShiftScheduleSelectedRoute[] | null | undefined,
  topology: PointTopology | null | undefined,
): VehicleTrajectory[] {
  if (!topology) return [];
  const aliases = facilityAliases(timelines);
  const index = indexTopology(topology);
  const out: VehicleTrajectory[] = [];
  for (const timeline of timelines) {
    const ordered = timeline.blocks
      .filter((block) => block.source !== 'hold')
      .sort((a, b) => a.plannedStartMinute - b.plannedStartMinute);
    let previous: VehicleTrajectory | null = null;
    for (const block of ordered) {
      if (block.plannedEndMinute - block.plannedStartMinute <= 1e-9) continue;
      const trajectory = block.taskType === 'passenger'
        ? passengerTrajectory(block, timeline.row, selectedRoutes, topology)
        : block.taskType === 'dispatch'
          ? moveTrajectory(block, timeline.row, topology, undefined, aliases)
          : stationStayTrajectory(block, timeline.row, index);
      if (!trajectory || trajectory.visits.length === 0) {
        // 停進設施格（整備、待命）：車離開正線了，前一段的停留到此為止
        if (block.taskType !== 'dispatch') previous = null;
        continue;
      }
      /*
       * 車在同一處接著下一段：中間那段車一直停在那裡（終點站折返、出場提早到站等發車）。
       * 不補上的話，兩段之間的月台看起來是空的，別台車可以排進來。
       */
      const tail = previous?.visits[previous.visits.length - 1];
      const head = trajectory.visits[0]!;
      // 到站點與發車點 0 秒相連（終點月台的停靠點 → 發車點）：車停在到站點等，發車才移過去
      const sameSpot = tail
        && (tail.nodeId === head.nodeId || index.zeroLinked.has(`${tail.nodeId}>${head.nodeId}`));
      if (tail && sameSpot && head.arriveSecond >= tail.departSecond) {
        tail.departSecond = head.arriveSecond;
      }
      out.push(trajectory);
      previous = trajectory;
    }
  }
  return out;
}

/**
 * 停在正線月台不動的卡（月台待命、機動、轉場留在月台）：整段時間佔著那個月台。
 *
 * 2026-11-29 實測：PMS04 在 NWU 待命 02:05～03:00、接著暫停到 03:15:30；PMS03 的出場移動
 * H5 → T3U → NWU 折返 → T3D 排在 03:05 經過 NWU。站位碰撞只比載客班次與待命，移動卡的路徑
 * 佔用又只看載客與移動卡，兩邊都沒看到這台停著的車，模擬器只能在 T05 出口外一直等。
 * 待命後面接的暫停由下方「同一處接著下一段」延長，跟載客折返同一套。
 */
function stationStayTrajectory(
  block: GeneratedScheduleBlock,
  timelineRow: number,
  index: TopologyIndex,
): VehicleTrajectory | null {
  const parked = isStandbyLikeTaskType(block.taskType) || (block.taskType === 'idle' && block.source === 'transition');
  const stationId = block.yardFacilityStationId?.trim();
  if (!parked || !stationId) return null;
  const nodeId = index.nodeIdByStationId.get(stationId) ?? block.yardFacilityNodeId?.trim();
  if (!nodeId || !index.labelById.has(nodeId)) return null;
  const visits = toResources([{
    nodeId,
    nodeLabel: index.labelById.get(nodeId) ?? block.yardFacilityLabel ?? stationId,
    arriveSecond: minuteToSecond(block.plannedStartMinute),
    departSecond: minuteToSecond(block.plannedEndMinute),
  }], index);
  return { blockId: block.id, timelineRow, kind: 'stay', label: block.label ?? block.id, visits };
}

/** 把 b 的時刻平移整數天，讓它跟 a 在日循環上最接近（跨午夜的卡片時刻會超過 1440 分） */
function alignDay(aSecond: number, bSecond: number): number {
  const days = Math.round((aSecond - bSecond) / DAY_SECONDS);
  return days * DAY_SECONDS;
}

type EdgeTraversal = {
  from: string;
  to: string;
  enter: number;
  exit: number;
  /** 格位 ↔ 入口點這一段：走的是哪個入口點的共用進出道、往外（出格）還是往裡（進格） */
  aisle?: { entrance: string; outbound: boolean };
};

function traversals(trajectory: VehicleTrajectory): EdgeTraversal[] {
  const out: EdgeTraversal[] = [];
  for (let i = 1; i < trajectory.visits.length; i += 1) {
    const a = trajectory.visits[i - 1]!;
    const b = trajectory.visits[i]!;
    if (a.nodeId === b.nodeId) continue;
    const aisle = yardAisleOf(a.nodeId, a.yardSlot === true, b.nodeId, b.yardSlot === true);
    out.push({ from: a.nodeId, to: b.nodeId, enter: a.departSecond, exit: b.arriveSecond, ...(aisle ? { aisle } : {}) });
  }
  return out;
}

function span(trajectory: VehicleTrajectory): [number, number] {
  const visits = trajectory.visits;
  return [visits[0]!.arriveSecond, visits[visits.length - 1]!.departSecond];
}

/**
 * 移動車經過一個點時，跟別台車至少要差開幾秒。
 *
 * 就是使用者設定的碰撞保護時間，不再乘 2。乘 2 是站位規則（後車到站 ≥ 前車離站 ＋ 兩倍
 * 保護，見 stationBerthConstraint），先前把它延伸到移動車經過的每一個點（入口點、
 * 轉線點、正線月台），那不是使用者訂的：衝突路口有號誌管，經過一個點只需要物理上的
 * 間隔（2026-11-09 使用者確認）。站位規則本身不受影響。
 */
export function movePassBufferSeconds(collisionProtectionSeconds: number | null | undefined): number {
  return Math.max(0, collisionProtectionSeconds ?? 0);
}

/**
 * 兩條軌跡之間的衝突（不同時間線、至少一方是移動卡）。
 * bufferSeconds：節點佔用至少差開的秒數（2 × 碰撞保護）。
 */
export function conflictsBetween(
  mine: VehicleTrajectory,
  other: VehicleTrajectory,
  bufferSeconds: number,
): PathConflict[] {
  if (mine.timelineRow === other.timelineRow) return [];
  if (mine.kind !== 'move' && other.kind !== 'move') return [];
  const [mStart, mEnd] = span(mine);
  const [oStart0, oEnd0] = span(other);
  const shift = alignDay((mStart + mEnd) / 2, (oStart0 + oEnd0) / 2);
  const oStart = oStart0 + shift;
  const oEnd = oEnd0 + shift;
  // 整段時間都不重疊（含緩衝）就不可能撞
  if (oStart - mEnd >= 2 * bufferSeconds || mStart - oEnd >= 2 * bufferSeconds) return [];

  const out: PathConflict[] = [];
  for (const a of mine.visits) {
    for (const raw of other.visits) {
      if (raw.nodeId !== a.nodeId) continue;
      const bArrive = raw.arriveSecond + shift;
      const bDepart = raw.departSecond + shift;
      const gap = Math.max(bArrive - a.departSecond, a.arriveSecond - bDepart);
      const laterStops = bArrive - a.departSecond >= a.arriveSecond - bDepart
        ? bDepart - bArrive > 1e-6 : a.departSecond - a.arriveSecond > 1e-6;
      const required = occupancyGapSeconds({
        berth: a.berth === true || raw.berth === true,
        bStops: laterStops,
        passSeconds: bufferSeconds,
      });
      if (gap < required - 1e-9) {
        out.push({
          kind: 'node', mine, other, nodeId: a.nodeId, nodeLabel: a.nodeLabel,
          mineSecond: a.arriveSecond, otherSecond: bArrive, gapSeconds: gap, requiredGapSeconds: required,
        });
      }
    }
  }
  const mineEdges = traversals(mine);
  const otherEdges = traversals(other).map((t) => ({ ...t, enter: t.enter + shift, exit: t.exit + shift }));
  const labelOf = (id: string) =>
    mine.visits.find((v) => v.nodeId === id)?.nodeLabel ?? other.visits.find((v) => v.nodeId === id)?.nodeLabel ?? id;
  for (const a of mineEdges) {
    for (const b of otherEdges) {
      if (a.from === b.from && a.to === b.to) {
        // 同向：先進先出
        if (traversalOvertakes(a.enter, a.exit, b.enter, b.exit)) {
          out.push({
            kind: 'overtake', mine, other, nodeId: a.from, nodeLabel: labelOf(a.from),
            toNodeId: a.to, toNodeLabel: labelOf(a.to), mineSecond: a.enter, otherSecond: b.enter,
            mineExitSecond: a.exit, otherExitSecond: b.exit,
          });
        }
      } else if (a.from === b.to && a.to === b.from) {
        // 對向：同一條軌道上的通過區間不能重疊
        if (a.enter < b.exit + bufferSeconds && b.enter < a.exit + bufferSeconds) {
          out.push({
            kind: 'head-on', mine, other, nodeId: a.from, nodeLabel: labelOf(a.from),
            toNodeId: a.to, toNodeLabel: labelOf(a.to), mineSecond: a.enter, otherSecond: b.enter,
            mineExitSecond: a.exit, otherExitSecond: b.exit,
          });
        }
      } else if (
        a.aisle && b.aisle
        && a.aisle.entrance === b.aisle.entrance
        && a.aisle.outbound !== b.aisle.outbound
      ) {
        // 對向（場區共用進出道）：一台出格往入口點、一台從入口點進別的格，走的是同一條通道
        if (a.enter < b.exit + bufferSeconds && b.enter < a.exit + bufferSeconds) {
          out.push({
            kind: 'head-on', mine, other, nodeId: a.aisle.entrance, nodeLabel: labelOf(a.aisle.entrance),
            toNodeId: a.aisle.outbound ? a.from : a.to, toNodeLabel: labelOf(a.aisle.outbound ? a.from : a.to),
            mineSecond: a.enter, otherSecond: b.enter, mineExitSecond: a.exit, otherExitSecond: b.exit, aisle: true,
          });
        }
      }
    }
  }
  return out;
}

/**
 * 給定軌跡集合裡，跟 subject 衝突的所有配對。
 * 用在排卡求解：subject 是候選位置的移動卡，others 是已定案的班次與移動卡。
 */
export function conflictsForTrajectory(
  subject: VehicleTrajectory,
  others: readonly VehicleTrajectory[],
  bufferSeconds: number,
): PathConflict[] {
  const out: PathConflict[] = [];
  for (const other of others) {
    if (other.blockId === subject.blockId) continue;
    out.push(...conflictsBetween(subject, other, bufferSeconds));
  }
  return out;
}

/** 整份班表的路徑衝突（每對只回報一次） */
export function findPathConflicts(
  trajectories: readonly VehicleTrajectory[],
  bufferSeconds: number,
): PathConflict[] {
  const byNode = new Map<string, Set<VehicleTrajectory>>();
  const order = new Map<VehicleTrajectory, number>();
  for (const [index, trajectory] of trajectories.entries()) {
    order.set(trajectory, index);
    for (const { nodeId } of trajectory.visits) {
      let occupants = byNode.get(nodeId);
      if (!occupants) byNode.set(nodeId, occupants = new Set());
      occupants.add(trajectory);
    }
  }
  const out: PathConflict[] = [];
  const seen = new Set<string>();
  for (const mine of trajectories) {
    if (mine.kind !== 'move') continue;
    const candidates = new Set<VehicleTrajectory>();
    for (const { nodeId } of mine.visits) {
      for (const other of byNode.get(nodeId) ?? []) {
        if (other.timelineRow !== mine.timelineRow) candidates.add(other);
      }
    }
    for (const other of [...candidates].sort((a, b) => order.get(a)! - order.get(b)!)) {
      if (other.blockId === mine.blockId) continue;
      if (other.kind === 'move') {
        const key = [mine.blockId, other.blockId].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
      }
      out.push(...conflictsBetween(mine, other, bufferSeconds));
    }
  }
  return out;
}

/**
 * 候選平移量：讓 subject 在每個衝突點剛好閃開對方（貼著緩衝邊緣）。
 * 回傳的是「subject 整條軌跡要平移幾秒」，正數＝往後、負數＝往前，由呼叫端篩選與排序。
 */
export function escapeShiftsFor(conflicts: readonly PathConflict[], bufferSeconds: number): number[] {
  const out = new Set<number>();
  for (const conflict of conflicts) {
    if (conflict.kind === 'node') {
      const mineVisit = conflict.mine.visits.find((v) => v.nodeId === conflict.nodeId);
      const otherVisit = conflict.other.visits.find((v) => v.nodeId === conflict.nodeId);
      if (!mineVisit || !otherVisit) continue;
      const shift = alignDay(mineVisit.arriveSecond, otherVisit.arriveSecond);
      const oArrive = otherVisit.arriveSecond + shift;
      const oDepart = otherVisit.departSecond + shift;
      const gap = (later: TrajectoryVisit) => occupancyGapSeconds({
        berth: mineVisit.berth === true || otherVisit.berth === true,
        bStops: later.departSecond - later.arriveSecond > 1e-6,
        passSeconds: bufferSeconds,
      });
      // 往前：我離開這個點要比對方到達早一個間隔
      out.add(Math.floor(oArrive - gap(otherVisit) - mineVisit.departSecond));
      // 往後：我到達這個點要比對方離開晚一個間隔
      out.add(Math.ceil(oDepart + gap(mineVisit) - mineVisit.arriveSecond));
    } else {
      const delta = conflict.otherSecond - conflict.mineSecond;
      out.add(Math.floor(delta - bufferSeconds));
      out.add(Math.ceil(delta + bufferSeconds));
      if (conflict.kind === 'head-on' && conflict.mineExitSecond != null && conflict.otherExitSecond != null) {
        // 對向要整段讓開：我出這段比對方進來早一個緩衝，或我進這段比對方出去晚一個緩衝
        out.add(Math.floor(conflict.otherSecond - bufferSeconds - conflict.mineExitSecond));
        out.add(Math.ceil(conflict.otherExitSecond + bufferSeconds - conflict.mineSecond));
      }
    }
  }
  return [...out];
}

/** 衝突的白話描述（給報告與診斷） */
export function describePathConflict(conflict: PathConflict, formatSecond: (second: number) => string): string {
  const who = (t: VehicleTrajectory) => `運用 ${t.timelineRow}「${t.label}」`;
  if (conflict.kind === 'node') {
    return `${who(conflict.mine)} ${formatSecond(conflict.mineSecond)} 經過「${conflict.nodeLabel}」，`
      + `${who(conflict.other)} ${formatSecond(conflict.otherSecond)} 也在那裡`
      + `（間隔 ${Math.round(conflict.gapSeconds ?? 0)} 秒`
      + `${conflict.requiredGapSeconds != null ? `，要 ${Math.round(conflict.requiredGapSeconds)} 秒` : ''}）`;
  }
  if (conflict.kind === 'overtake') {
    return `${who(conflict.mine)} 與 ${who(conflict.other)} 同向走「${conflict.nodeLabel}」→「${conflict.toNodeLabel}」，`
      + '後進的車要先出，等於要穿過前車';
  }
  if (conflict.aisle) {
    return `${who(conflict.mine)} 與 ${who(conflict.other)} 在「${conflict.nodeLabel}」的格位進出道上一進一出、`
      + '對向同時通過（同一入口點的格位共用一條進出道）';
  }
  return `${who(conflict.mine)} 與 ${who(conflict.other)} 在「${conflict.nodeLabel}」—「${conflict.toNodeLabel}」對向同時通過`;
}

/** 路網上的場區格位（設施點）。排卡與最終驗證都用這一份判斷哪些路段屬於格位進出道 */
export function yardSlotNodeIds(topology: PointTopology): Set<string> {
  return new Set(topology.nodes.filter((node) => node.kind === 'facility').map((node) => node.id));
}

/**
 * 格位 ↔ 入口點這段路屬於哪一條共用進出道。
 *
 * 路網把每個格位畫成各自一條邊接到入口點（星狀），但實體上同一個入口點底下的格位排在
 * 同一條通道兩側：出格的車往入口點開、進格的車從入口點往裡開，走的是同一條軌道。
 * 只看「同一對節點」的話，H5 → 入口 與 入口 → H2 看起來是兩條路，可以同時對開，
 * 實際上兩台車在通道裡迎面卡死（2026-11-18、11-23、11-24 凌晨 03:05 PMS03 出 H5、PMS11 進 H2）。
 * 所以同一入口點的格位聯絡線一律當成同一條雙向路段：一進一出不能重疊，同向照樣先進先出。
 * 格位 ↔ 格位（區內換格）不算。
 */
export function yardAisleOf(
  fromNodeId: string,
  fromIsSlot: boolean,
  toNodeId: string,
  toIsSlot: boolean,
): { entrance: string; outbound: boolean } | null {
  if (fromIsSlot === toIsSlot) return null;
  return fromIsSlot ? { entrance: toNodeId, outbound: true } : { entrance: fromNodeId, outbound: false };
}

/**
 * 移動卡途經點對回路網節點 id，跟 yardMoveViaLabels 一一對應；對不到的位置是 null。
 *
 * 有 yardMoveViaNodeIds（新班表）而且每個 id 都還在路網上就直接用——地圖改名不影響。
 * 舊班表只有名稱：照名稱對；名稱對不到時，起點用卡上記的設施節點，再用班表裡同名設施記下的節點 id
 * （見 {@link facilityAliases}）。同名的節點不只一個時不挑，回 null。
 */
export function resolveMoveViaNodeIds(
  block: GeneratedScheduleBlock,
  topology: PointTopology,
  aliases?: ReadonlyMap<string, string>,
): Array<string | null> {
  const labels = block.yardMoveViaLabels ?? [];
  const index = indexTopology(topology);
  const stored = block.yardMoveViaNodeIds;
  if (stored && stored.length === labels.length && stored.every((id) => index.labelById.has(id))) return [...stored];
  return labels.map((raw, position) => {
    const label = raw.trim();
    let id = index.ambiguousLabels.has(label) ? undefined : index.nodeIdByLabel.get(label);
    if (!id && position === 0 && block.yardExitFacilityNodeId && index.labelById.has(block.yardExitFacilityNodeId)) {
      id = block.yardExitFacilityNodeId;
    }
    if (!id) {
      // 名稱對不到：地圖改過名（例：設施 132 從 D1 改叫 H1），卡片上記的名稱是舊的。
      // 用班表裡同名設施記下的節點 id 對回去——節點 id 不會跟著改名變。
      const aliasId = aliases?.get(label);
      if (aliasId && index.labelById.has(aliasId)) id = aliasId;
    }
    return id ?? null;
  });
}

/** 節點 id 在路網上現在叫什麼（改過名就是新名字） */
export function topologyLabelOf(topology: PointTopology, nodeId: string): string {
  return indexTopology(topology).labelById.get(nodeId) ?? nodeId;
}

/**
 * 排班結束時把每張移動卡的途經點名稱換成節點 id 記下（yardMoveViaNodeIds）。
 * 要在所有會改途經點的步驟之後做；名稱對不到唯一節點的卡不記，之後照名稱對（驗證會擋下）。
 */
export function stampMoveViaNodeIds(
  timelines: GeneratedScheduleTimeline[],
  topology: PointTopology | null | undefined,
): void {
  if (!topology) return;
  const aliases = facilityAliases(timelines);
  for (const timeline of timelines) {
    for (const block of timeline.blocks) {
      const labels = block.yardMoveViaLabels;
      if (block.taskType !== 'dispatch' || !labels || labels.length === 0) continue;
      const { yardMoveViaNodeIds: _stale, ...rest } = block;
      const ids = resolveMoveViaNodeIds(rest as GeneratedScheduleBlock, topology, aliases);
      if (ids.every((id) => id != null)) block.yardMoveViaNodeIds = ids as string[];
      else delete block.yardMoveViaNodeIds;
    }
  }
}
