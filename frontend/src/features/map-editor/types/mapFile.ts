import type { FacilityName, FacilityType } from './facility'
import type { PointTopology } from './pointTopology'

/** 地圖檔 JSON 版本（匯入時向下相容 v1） */
export const MAP_FILE_SCHEMA_VERSION = 2
export const MAP_FILE_SCHEMA_VERSION_V1 = 1

export interface MapPixelSize {
  width: number
  height: number
}

export interface MapAreaLayoutEntry {
  xPx: number
  yPx: number
  wPx: number
  hPx: number
  borderPx: number
  borderColor?: string
  fillColor?: string
}

export interface MapAreaDomainEntry {
  xMinM: number
  xMaxM: number
  yMinM: number
  yMaxM: number
}

export interface MapAreaMqttFieldsEntry {
  topic?: string
  vehicleIdField?: string
  xField?: string
  yField?: string
  latField?: string
  lonField?: string
}

export interface MapAreaViewEntry {
  panXM: number
  panYM: number
  zoom: number
  pxPerMeterX?: number
  pxPerMeterY?: number
  contentOffsetPxX?: number
  contentOffsetPxY?: number
}

/** Track 四角圓角（公尺）：左上、右上、右下、左下 */
export interface MapTrackCornerRadiusMeters {
  tl?: number
  tr?: number
  br?: number
  bl?: number
}

/** Geofence 文字子元件（標籤錨點為場域絕對公尺） */
export interface MapGeofenceLabel {
  id: string
  text: string
  x: number
  y: number
  rotationDeg?: number
  fontSizePx?: number
  fontWeight?: 'normal' | 'bold'
  labelBoxWidthPx?: number
  labelBoxHeightPx?: number
}

/** Geofence 多邊形與樣式參數（皆放在 parameters 內） */
export interface MapGeofenceParameters {
  verticesMeters?: Array<{ x: number; y: number }>
  strokeStyle?: 'solid' | 'dashed' | 'dotted'
  strokeWidthPx?: number
  strokeColor?: string
  fillEnabled?: boolean
  fillColor?: string
  /** 填色不透明度 0–1 */
  fillOpacity?: number
  labels?: MapGeofenceLabel[]
  /** 場域範圍（公尺，min/max；未設定可為 null） */
  refFieldXMinM?: number | null
  refFieldXMaxM?: number | null
  refFieldYMinM?: number | null
  refFieldYMaxM?: number | null
}

/** 場域座標（單點；號誌／智慧桿／月台門） */
export interface MapRefFieldPositionParameters {
  refFieldXM?: number | null
  refFieldYM?: number | null
}

/** 場域範圍（軌道／設施／圍籬） */
export interface MapRefFieldBoundsParameters {
  refFieldXMinM?: number | null
  refFieldXMaxM?: number | null
  refFieldYMinM?: number | null
  refFieldYMaxM?: number | null
}

export interface MapFileFacilityEntry {
  id: string
  type: FacilityType
  name: FacilityName
  customName: string
  /** 場域絕對公尺座標：原點左下 (xMinM, yMinM)，x 向右、y 向上 */
  positionMeters: { x: number; y: number }
  /** 區域座標：Area 內左下原點（非地圖像素）；拉伸外框時不變 */
  areaPosition?: { x: number; y: number }
  /** @deprecated 舊欄位名；匯入時仍相容 */
  areaPositionPx?: { x: number; y: number }
  /** 區域尺寸：Area 座標系單位；拉伸外框時不變 */
  areaSizePx?: { w: number; h: number }
  /** 定位時 Area layout 寬/長（渲染錨點；拉伸外框時不變） */
  areaLayoutAnchor?: { wPx: number; hPx: number }
  rotationDeg: number
  currentState?: string
  slotOccupancy?: string
  slotEquipmentState?: string
  slotOccupancyEnabled?: Record<string, boolean>
  slotEquipmentEnabled?: Record<string, boolean>
  /** @deprecated 僅舊版匯入；會轉成 areaSizePx，不再寫回 */
  sizeMeters?: { w: number; h: number }
  parameters?: Record<string, unknown>
}

export interface MapFileAreaEntry {
  id: string
  customName: string
  layout: MapAreaLayoutEntry
  domain: MapAreaDomainEntry
  showRuler?: boolean
  mqtt?: MapAreaMqttFieldsEntry
  view?: MapAreaViewEntry
  facilities: MapFileFacilityEntry[]
  /** 軌道生成當下的參數（見 MapAreaObject.trackGenRecord） */
  trackGenRecord?: unknown
  /** 軌道接點（見 MapAreaObject.trackJoints） */
  trackJoints?: Array<{ id: string; px: number; py: number; xM: number; yM: number }>
}

/** 路線群組：第一層目錄，內含多條營運路線 */
export interface MapRouteGroup {
  groupId: string
  displayName: string
  routeIds: string[]
  createdAt?: string
  updatedAt?: string
}

/**
 * 模擬／圖台渲染用折點。站點帶 stationId（鎖定）；其餘為虛擬折點，協助無站點折角處走線。
 * px/py 為圖台像素；x/y 為場域公尺（可選，供同步與他端還原）。
 */
export interface MapRoutePathWaypoint {
  px: number
  py: number
  x?: number
  y?: number
  stationId?: string
}

/** 地圖內營運路線：名稱由使用者定義，站序為 DockingPoint stationId */
export interface MapPlannedRoute {
  routeId: string
  displayName: string
  stationIds: string[]
  /**
   * 模擬路線繪製折點（含站點與虛擬折點）。有值且 ≥2 點時，圖台優先依此折線繪製。
   */
  pathWaypoints?: MapRoutePathWaypoint[]
  /** 走完路線平均時間（秒）；不含月台門停靠 */
  avgTravelTimeSeconds?: number | null
  /** 走完路線最快時間（秒）；不含月台門停靠 */
  minTravelTimeSeconds?: number | null
  createdAt?: string
  updatedAt?: string
}

export interface MapFileBasemapEntry {
  id: string
  customName?: string
  layout: MapAreaLayoutEntry
  parameters?: Record<string, unknown>
}

export interface MapFileV2 {
  schemaVersion: typeof MAP_FILE_SCHEMA_VERSION
  mapId: string
  displayName: string
  description?: string
  /** 地圖版本號，預設 v0.0.1 */
  version?: string
  createdAt?: string
  updatedAt?: string
  /** 監控畫布像素尺寸 */
  pixelSize: MapPixelSize
  /** 畫布可視原點對應的內容座標（自上方／左側裁切後 > 0） */
  pixelOrigin?: { x: number; y: number }
  areas: MapFileAreaEntry[]
  /** 地圖層底圖（與 Area 同層；可載入圖片或 OpenDRIVE） */
  basemaps?: MapFileBasemapEntry[]
  routeGroups?: MapRouteGroup[]
  routes?: MapPlannedRoute[]
  /**
   * 地圖上要顯示的路線 id 列表（眼睛開關）。
   * 省略或空陣列＝全部隱藏；匯入／載入時依此還原，不強制全開。
   */
  visibleRouteIds?: string[]
  /** 點位拓撲／路網拓撲（停靠點／途經點／設施有向時間距離網路） */
  pointTopology?: PointTopology
  /**
   * 建立模式：blank＝空白圖台；trackGen＝進場即鋪滿高精地圖元件。
   * 省略視為 blank（舊檔相容）。
   */
  creationMode?: MapCreationMode
  /**
   * 這張地圖發過的最大數字編號（設施、區域、底圖共用一個流水號）。新編號一律從它的下一號起，
   * 刪掉的編號不再發出去：班表、訂單用編號指地圖上的點，重複使用會讓舊班表指到另一個點。
   * 舊檔沒有這個欄位：以檔內現有的最大編號為準。
   */
  idHighWater?: number
}

/** 新建地圖工作流 */
export type MapCreationMode = 'blank' | 'trackGen'

/** @deprecated v1 格式；匯入時自動升級為 v2 */
export interface MapFileCoordinateSystem {
  extentMeters: { width: number; height: number }
  description?: string
}

export interface MapFileV1 {
  schemaVersion: typeof MAP_FILE_SCHEMA_VERSION_V1
  mapId: string
  displayName: string
  description?: string
  coordinateSystem: MapFileCoordinateSystem
  mapCenterMeters?: { x: number; y: number }
  facilities: MapFileFacilityEntry[]
}

export type MapFileV1OrV2 = MapFileV1 | MapFileV2
