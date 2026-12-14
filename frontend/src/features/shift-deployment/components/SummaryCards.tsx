import type { ReactNode } from 'react';
import {
  AlertTriangle,
  CircleX,
  Clock,
  Pause,
  Play,
  User,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  CurrentModeData,
  DataStatsData,
  ExecutingScheduleData,
  MajorEventData,
  ShiftDeploymentAction,
} from '../types';
import { RingProgress } from './RingProgress';
import { Button } from '../../../components/ui';
import { DeployTag, levelText, statusText } from './DeployTag';
import { useAuth } from '../../access-control/AuthContext';

/** 設計稿 .card：淡藍底、圓角 12、內距 12／16、標題與內容間距 8；四張卡同高 230 */
const CARD = 'flex h-[230px] min-w-0 flex-col gap-2 rounded-xl bg-surface-theme-light px-4 py-3';
/** 設計稿 .chip：灰 20% 底、圓角 8、內距 4／8、粗體小字 */
const CHIP = 'inline-flex shrink-0 items-center whitespace-nowrap rounded-lg bg-gray-400/20 px-2 py-1 text-body-s-bold text-text-primary';

export function SummaryCards({
  mode,
  stats,
  schedule,
  event,
  dispatchEnabled,
  onAction,
}: {
  mode: CurrentModeData;
  stats: DataStatsData;
  schedule: ExecutingScheduleData;
  /** 今天最新一筆嚴重事件；沒有就是 null */
  event: MajorEventData | null;
  /** 即時調度引擎目前有沒有在自動下訂單；null 表示還沒拉到、狀態未知 */
  dispatchEnabled: boolean | null;
  onAction: (action: ShiftDeploymentAction) => void;
}) {
  const { t } = useTranslation();
  const canAdjust = useAuth().can('operations.shift-deployment.adjust');
  /*
   * 設計稿：調度引擎在跑時顯示「當前班表＋進行中＋暫停部署」；暫停時班表沒有在執行，顯示
   * 「尚未執行任何班表＋開始部署」。先前只看班表是不是「使用中」，引擎暫停時會出現
   * 「進行中」卻配「開始部署」（雙環境比對 D01-7）。引擎狀態還沒拉到時照班表顯示。
   */
  const hasSchedule = Boolean(schedule.statusLabel) && schedule.scheduleName !== '—' && dispatchEnabled !== false;

  return (
    // 設計稿四張卡寬度比例 188：300：320：260（數據統計、執行班表最窄 300）
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,188fr)_minmax(300px,300fr)_minmax(300px,320fr)_minmax(0,260fr)]">
      <section className={CARD}>
        <CardHead title={t('shiftDeployment.summary.currentMode')} />
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5 overflow-hidden rounded-xl bg-emerald-400/20 p-2.5 text-center text-text-primary ring-1 ring-inset ring-status-success-light">
          <div className="w-full truncate text-headline-1">{statusText(mode.modeLabel, t)}</div>
          <div className="w-full truncate text-body-s-bold">{levelText(mode.modeLevel, t)}</div>
        </div>
      </section>

      <section className={CARD}>
        <CardHead title={t('shiftDeployment.summary.dataStats')}>
          {/* 還沒有完成的班次時沒有準點率可言，寫「—」不寫 0%（BUG-060） */}
          <span className={CHIP}>{stats.completedCount > 0 ? t('shiftDeployment.summary.ontimeRate', { pct: stats.ontimePct }) : t('shiftDeployment.summary.ontimeRateNone')}</span>
        </CardHead>
        <div className="flex min-h-0 flex-1 items-center">
          <div className="flex flex-1 flex-col items-center gap-2 px-3">
            <RingProgress
              value={stats.achievementPct}
              caption={t('shiftDeployment.summary.achievement')}
            />
            <div className="flex items-center gap-3 whitespace-nowrap text-body-s-bold text-text-primary">
              <span>{t('shiftDeployment.summary.total', { count: stats.totalCount })}</span>
              <i className="h-3.5 w-px bg-border-quaternary" aria-hidden />
              <span>{t('shiftDeployment.summary.completed', { count: stats.completedCount })}</span>
            </div>
          </div>
          <div className="my-2.5 w-px self-stretch bg-border-quaternary" />
          <div className="flex min-w-22.5 shrink-0 flex-col gap-2 whitespace-nowrap pl-2.5 text-body-s-bold text-text-secondary">
            <StatRow icon={<Clock className="size-4" />} label={t('shiftDeployment.summary.delayed')} value={stats.delayedCount} />
            <StatRow icon={<AlertTriangle className="size-4" />} label={t('shiftDeployment.summary.abnormal')} value={stats.abnormalCount} />
            <StatRow icon={<CircleX className="size-4" />} label={t('shiftDeployment.summary.cancelled')} value={stats.cancelledCount} />
          </div>
        </div>
      </section>

      <section className={CARD}>
        <CardHead title={t('shiftDeployment.summary.executingSchedule')}>
          {/* 權限表「班表部署 → 調整申請」 */}
          {canAdjust ? (
            <Button size="compact" variant="outlined" onPress={() => onAction({ kind: 'schedule-adjust' })}>
              {t('shiftDeployment.summary.scheduleAdjust')}
            </Button>
          ) : null}
        </CardHead>
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          {hasSchedule ? (
            <>
              <div className="flex min-h-0 flex-1 items-center gap-2.5">
                <ScheduleMain tone="success">
                  <div className="flex items-center gap-1 whitespace-nowrap text-text-tertiary">
                    <span className="text-body-s">{statusText(metaHead(schedule.scheduleMeta), t)}</span>
                    <span className="text-body-xs">{metaTail(schedule.scheduleMeta).split(' ').map((word) => statusText(word, t)).join(' ')}</span>
                  </div>
                  <div className="truncate text-headline-4 text-text-primary">{schedule.scheduleName}</div>
                  <div className="flex items-center gap-1 text-body-s text-text-tertiary">
                    {t('shiftDeployment.summary.reviewer')}
                    <User className="size-4 shrink-0 text-text-primary" />
                    <span className="text-body-s-bold text-text-primary">{schedule.reviewerName}</span>
                  </div>
                </ScheduleMain>
                <DeployTag tone="ok" dot>{statusText(schedule.statusLabel, t)}</DeployTag>
              </div>
              {schedule.request ? (
                <div className="flex shrink-0 items-center gap-2.5">
                  <ScheduleMain tone="warning">
                    <div className="text-body-s text-text-tertiary">{t('shiftDeployment.summary.changeRequest')}</div>
                    <div className="truncate text-body-m-bold text-text-secondary">{schedule.request.name}</div>
                  </ScheduleMain>
                  <DeployTag tone="review" dot>{statusText(schedule.request.statusLabel, t)}</DeployTag>
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-0.5 text-text-secondary">
              <span className="py-2 text-headline-4">(¯▿¯)ง</span>
              <span className="text-body-s-bold">{t('shiftDeployment.summary.noSchedule')}</span>
            </div>
          )}
          <DispatchToggle dispatchEnabled={dispatchEnabled} onAction={onAction} />
        </div>
      </section>

      <section className={CARD}>
        <CardHead title={t('shiftDeployment.summary.majorEvent')} />
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          {event ? (
            <button
              type="button"
              onClick={() => onAction({ kind: 'event-open' })}
              className="flex shrink-0 items-center gap-2 overflow-hidden rounded-xl bg-surface-secondary p-2 text-left ring-1 ring-inset ring-border-danger-light transition hover:bg-link-standard-hover"
            >
              <AlertTriangle className="size-6 shrink-0 text-status-error-emphasis" />
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="truncate text-body-m-bold text-text-primary">{event.title}</div>
                <div className="truncate text-body-s text-text-tertiary">{levelText(event.level, t)}</div>
              </div>
              <div className="flex shrink-0 flex-col items-end text-right text-body-xs text-text-tertiary">
                <div>{event.date}</div>
                <div>{event.time}</div>
              </div>
            </button>
          ) : null}
          <div className="grid min-h-0 flex-1 place-items-center truncate rounded-xl bg-surface-gray-light px-3 py-2 text-body-xs text-text-tertiary">
            {event ? t('shiftDeployment.summary.noMoreEvents') : t('shiftDeployment.summary.noEventToday')}
          </div>
        </div>
      </section>
    </div>
  );
}

/** scheduleMeta 是「當前班表 使用中」：第一個詞是標題，其餘是說明 */
function metaHead(meta: string): string {
  return meta.split(' ')[0] ?? meta;
}
function metaTail(meta: string): string {
  return meta.split(' ').slice(1).join(' ');
}

function CardHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-5 items-center gap-2">
      <h2 className="min-w-0 flex-1 truncate text-body-m-bold text-text-primary">{title}</h2>
      {children}
    </div>
  );
}

/** 設計稿 .sch-main：左 4px 狀態色直線、左內距 12 */
function ScheduleMain({ tone, children }: { tone: 'success' | 'warning'; children: ReactNode }) {
  return (
    <div
      className={`flex min-w-0 flex-1 flex-col justify-center gap-0.5 self-stretch border-l-4 pl-3 ${
        tone === 'success' ? 'border-status-success' : 'border-status-warning-emphasis'
      }`}
    >
      {children}
    </div>
  );
}

/**
 * 即時調度引擎的部署開關：暫停／開始自動下訂單。
 *
 * 要在地端拿模擬器測試時，得先讓真實班表停下來，不然調度引擎跟模擬器手動
 * 建的測試單會搶同一批車。暫停不影響已經在跑的訂單，車輛照樣把手上這一趟
 * 開完，只是不會再收到下一張——真的要清空車隊還是得等在跑的訂單自然結束，
 * 或另外用取消。
 *
 * 一顆滿版按鈕（設計稿放在執行班表卡底部）切換：暫停中時「開始部署」是主要動作（藍色實心）；調度中時「暫停部署」是
 * 次要動作（灰色淡底）。狀態讀不到時不給按，免得按了不知道結果。
 */
function DispatchToggle({
  dispatchEnabled,
  onAction,
}: {
  dispatchEnabled: boolean | null;
  onAction: (action: ShiftDeploymentAction) => void;
}) {
  const { t } = useTranslation();
  // 權限表「班表部署 → 部署／啟用」：沒有就不給暫停／開始部署（後端同一個權限擋）
  if (!useAuth().can('operations.shift-deployment.deploy')) return null;
  return dispatchEnabled === true
    ? (
      <Button block hierarchy="subordinate" variant="tonal" leadingIcon={<Pause />} className="shrink-0 whitespace-nowrap" onPress={() => onAction({ kind: 'dispatch-pause' })}>
        {t('shiftDeployment.dispatch.pause')}
      </Button>
    )
    : (
      <Button block hierarchy="superior" variant="filled" leadingIcon={<Play />} className="shrink-0 whitespace-nowrap" onPress={() => onAction({ kind: 'dispatch-start' })} disabled={dispatchEnabled === null}>
        {t('shiftDeployment.dispatch.start')}
      </Button>
    );
}

function StatRow({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: number;
}) {
  // 設計稿 .kv：圖示＋標籤（次要字色），數字靠右、Headline 3
  return (
    <div className="flex items-center gap-1.5">
      {icon}
      {label}
      <b className="ml-auto text-headline-3 text-text-primary">{value}</b>
    </div>
  );
}
