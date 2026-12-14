export type ShiftListTab = 'mainline' | 'maintenance';

export type ShiftDeploymentAction =
  | { kind: 'schedule-adjust' }
  | { kind: 'event-open' }
  | { kind: 'vehicle-stop'; vehicleCode: string }
  | { kind: 'vehicle-start'; vehicleCode: string }
  | { kind: 'vehicle-reset'; vehicleCode: string }
  | { kind: 'shift-detail'; tab: ShiftListTab; row: ShiftRow }
  | { kind: 'shift-cancel'; row: ShiftRow }
  | { kind: 'dispatch-pause' }
  | { kind: 'dispatch-start' };

export type CurrentModeData = {
  modeLabel: string;
  modeLevel: string;
};

export type DataStatsData = {
  ontimePct: number;
  achievementPct: number;
  totalCount: number;
  completedCount: number;
  delayedCount: number;
  abnormalCount: number;
  cancelledCount: number;
};

export type ExecutingScheduleData = {
  scheduleMeta: string;
  statusLabel: string;
  scheduleName: string;
  reviewerName: string;
  periods: string[];
  pending: boolean;
  /** 待核准的班表調整申請（設計稿：當前班表下方第二列，橘色直線＋「審核階段」） */
  request: { name: string; statusLabel: string } | null;
};

export type MajorEventData = {
  title: string;
  level: string;
  date: string;
  time: string;
};

export type ShiftRow = {
  shiftKey: string;
  tripCode: string;
  directionLabel: string;
  vehicleCode: string;
  routeStations: string;
  /** SQL 的這一段索引；車端還沒回報、沒有站序時是 null */
  segmentIndex: number | null;
  /** SQL 依距離算的這一段還剩幾 %；未知是 null（不是 100，也不是 0） */
  segmentRemainPct: number | null;
  /** 後端記下的各段距離分母（公尺），key 是目標站點 ID */
  legDistanceMax: Record<string, number>;
  statusLabel: string;
  statusBg: string;
  statusColor: string;
  departTime: string;
  maintTypeLabel?: string;
  /**
   * 原始訂單狀態（PENDING／PROCESSING／END／FAULTED）。
   *
   * 整備班次的 shiftKey 來自班表計畫區塊（block id），不是真的 operation_orders
   * 訂單，這個欄位在那裡會是空字串——取消只對正線班次的真訂單開放。
   */
  orderStatus: string;
  /** 運行班表上還沒發單的班次是 false（沒有訂單可看詳情、可取消）；即時查詢來的一律有單 */
  hasOrder?: boolean;
  /** 已完成：路線進度直接畫到終點 */
  routeDone?: boolean;
};

/** 班表調整申請第 2 步的分區卡（申請內容、影響摘要、輸入確認共用；設計稿為對話框內分區底色） */
export const ADJUST_SECTION_CARD = 'rounded-xl bg-surface-sub-popup p-5';
