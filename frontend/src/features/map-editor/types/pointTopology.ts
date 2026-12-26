/** 路網拓撲：點位／設施之間的有向時間距離網路（附著於地圖檔） */

export const POINT_TOPOLOGY_VERSION = 1 as const

export type PointTopologyNodeKind =
  | 'docking'
  | 'waypoint'
  | 'facility'
  /** 大型設施內的設施停靠點（拓撲上為琥珀色） */
  | 'facility-docking'
  /**
   * 交叉軌道途經點（RailCross 四口 lt／lb／rt／rb）。
   * 穩定 id＝`xcwp:<facilityId>:lt|lb|rt|rb`；對外站序 id＝portal.waypointCode。
   */
  | 'cross-waypoint'

/**
 * 拓撲編輯器內的節點佈局座標（畫布像素，原點左上）。
 * 與地圖場域公尺座標分開，搬動節點不改地圖真實位置。
 */
export type PointTopologyNode = {
  id: string
  kind: PointTopologyNodeKind
  /** 顯示名稱（開啟編輯器時會自設施同步） */
  label: string
  /** DockingPoint／交叉軌道途經點的對外代號（waypointCode）；一般 Waypoint 可省略（用 facility id） */
  stationId?: string
  x: number
  y: number
  /** 穩定色碼（#rrggbb） */
  color: string
}

/**
 * 有向邊：一條線只代表一個方向。
 * 兩節點之間最多兩條邊（A→B 與 B→A 各一），不可再多。
 */
export type PointTopologyEdge = {
  id: string
  fromNodeId: string
  toNodeId: string
  minTravelTimeSeconds: number | null
  avgTravelTimeSeconds: number | null
  distanceMeters: number | null
  /**
   * 拓撲畫布上，二次貝塞爾控制點相對弦中點的偏移（像素）。
   * 省略或 null＝依預設（直線或整備分扇）；拖線徑後寫入。
   */
  curveOffsetX?: number | null
  curveOffsetY?: number | null
}

/** 一條路線（起站→終站）上可以等車的位置 */
export type ControlPointLeg = {
  /** 站序代號，含途經點；訂單用起訖站對到這條路線 */
  stationIds: string[]
  /** 對應的路網節點 */
  nodeIds: string[]
  lengthMeters: number
  /** 從場區入口點開出來／開進場區入口點 */
  fromYard: boolean
  toYard: boolean
  /** 路上沒有地方等的路線（S1、S2…）：確定能一路開到底才出發 */
  startCode: string | null
  /** 路上的控制點（C1、C2…），離起站幾公尺 */
  points: { code: string; atMeters: number }[]
}

/** leg 的車開過 holdMeters（控制點，0＝起點）之前，先到的 other 要先開過 otherClearMeters */
export type ControlPointConflict = {
  /** legs 的索引 */
  leg: number
  other: number
  holdMeters: number
  /** 兩邊從哪裡開始不能同時有車；照班表誰先開到自己這一端，誰就先走 */
  fromMeters: number
  otherFromMeters: number
  otherClearMeters: number
}

export type ControlPoints = {
  /** 規劃時的地圖內容指紋；跟現在的地圖不同就要重新規劃 */
  signature: string
  legs: ControlPointLeg[]
  conflicts: ControlPointConflict[]
}

export type PointTopology = {
  version: typeof POINT_TOPOLOGY_VERSION
  nodes: PointTopologyNode[]
  edges: PointTopologyEdge[]
  /** 控制點規劃結果（utils/controlPoints.ts）；沒有就是還沒規劃過 */
  controlPoints?: ControlPoints
}

export function emptyPointTopology(): PointTopology {
  return {
    version: POINT_TOPOLOGY_VERSION,
    nodes: [],
    edges: [],
  }
}
