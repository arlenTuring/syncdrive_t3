import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize, Minimize } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ShiftDeploymentAction, ShiftListTab, ShiftRow } from '../types';
import { ShiftRouteTrack } from './ShiftRouteTrack';
import {
  DeployTag,
  isDelayedStatusLabel,
  isDoneStatusLabel,
  maintTaskText,
  statusText,
  tripStatusTone,
} from './DeployTag';
import { Button, IconButton, Pagination, Tabs, tabPanelProps } from '../../../components/ui';
import { useAuth } from '../../access-control/AuthContext';
import { STICKY_SCROLL_CONTAINER_CLASS, StickyColumnScrollbar } from '../../../components/StickyColumnScrollbar';
import { useFitPageSize, usePagedRows } from '../hooks/useFitPageSize';

/**
 * 班次表（設計稿 .trips）：淡藍底卡片，工具列＝頁籤、目前班表標籤、全螢幕鈕；
 * 表格首欄（代號）與末欄（操作）固定，中間橫向捲動，捲軸只畫在中間（StickyColumnScrollbar）。
 */
export function DeploymentShiftTable({
  scheduleName,
  pendingName,
  mainline,
  maintenance,
  onAction,
}: {
  scheduleName: string;
  /** 待審核的班表調整申請；沒有就是 null */
  pendingName: string | null;
  mainline: ShiftRow[];
  maintenance: ShiftRow[];
  onAction: (action: ShiftDeploymentAction) => void;
}) {
  const { t } = useTranslation();
  // 權限表「班表部署 → 撤銷申請」：取消班次（後端 order/cancel 同一個權限擋）
  const canCancel = useAuth().can('operations.shift-deployment.revoke');
  const [tab, setTab] = useState<ShiftListTab>('mainline');
  const [full, setFull] = useState(false);
  const rows = tab === 'mainline' ? mainline : maintenance;
  const withCancel = canCancel && tab === 'mainline';
  const scrollRef = useRef<HTMLDivElement>(null);
  // 設計稿：每頁列數依表格可用高度自動算，分頁列固定在底部，整頁不捲動（雙環境比對 D01-6、D05-1）
  const fit = useFitPageSize(scrollRef);
  const paged = usePagedRows(rows, fit);
  const changeTab = (next: ShiftListTab) => {
    setTab(next);
    paged.reset();
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-surface-theme-light">
      <div className="flex h-11.5 shrink-0 items-center gap-3 px-3 py-1">
        <div className="flex min-w-0 flex-1 self-stretch">
          <Tabs
            idBase="deployment-shift"
            label={t('shiftDeployment.table.tabsLabel')}
            value={tab}
            onChange={changeTab}
            items={[
              { id: 'mainline', label: t('shiftDeployment.table.tabMainline') },
              { id: 'maintenance', label: t('shiftDeployment.table.tabMaintenance') },
            ]}
          />
        </div>
        <CurrentScheduleChips scheduleName={scheduleName} pendingName={pendingName} />
        <IconButton
          label={t('shiftDeployment.table.fullscreen')}
          icon={<Maximize />}
          size="small"
          hierarchy="subordinate"
          variant="standard"
          onPress={() => setFull(true)}
        />
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          {...tabPanelProps('deployment-shift', tab)}
          className={`min-h-0 flex-1 overflow-auto ${STICKY_SCROLL_CONTAINER_CLASS}`}
        >
          {/* 設計稿 .trips-t：欄寬 100／150／150／464／150／90（合計 1104），table-fixed 依比例放大，所以這裡用同比例的百分比
              （雙環境比對 D01-4 欄寬比例）。最小寬 920：1440 寬視窗不出橫向捲軸（D12-1）。
              可取消班次時操作欄要放兩顆鈕，從路線進度挪 4% 給操作欄。 */}
          <table className="t3-table t3-table--on-card w-full min-w-[920px] table-fixed border-separate border-spacing-0 text-left">
            <colgroup>
              <col className="w-[9.06%]" />
              <col className="w-[13.59%]" />
              <col className="w-[13.59%]" />
              <col className={withCancel ? 'w-[38.03%]' : 'w-[42.03%]'} />
              <col className="w-[13.59%]" />
              <col className={withCancel ? 'w-[12.14%]' : 'w-[8.14%]'} />
            </colgroup>
            <thead>
              <tr>
                <Th sticky="left">{t('shiftDeployment.table.tripCode')}</Th>
                <Th>{t('shiftDeployment.table.vehicle')}</Th>
                <Th>{t('shiftDeployment.table.shiftStatus')}</Th>
                <Th>{t('shiftDeployment.table.routeProgress')}</Th>
                {/* deploy.html：正線、整備最後一欄都是「實際發車時間」，內容「預計 → 實際」（雙環境比對 D01-4、D02-1） */}
                <Th>{t('shiftDeployment.table.departTime')}</Th>
                <Th sticky="right">{t('shiftDeployment.table.actions')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr data-empty>
                  <td colSpan={6} className="py-10 text-center text-text-quaternary">
                    {t('shiftDeployment.table.empty')}
                  </td>
                </tr>
              ) : (
                paged.pageRows.map((row) => (
                  <tr key={row.shiftKey} data-delay={isDelayed(row) || undefined} data-done={isDone(row) || undefined}>
                    <Td sticky="left">{row.tripCode}</Td>
                    <Td>{row.vehicleCode}</Td>
                    <Td><StatusTag label={row.statusLabel} /></Td>
                    <Td><ShiftRouteTrack row={row} /></Td>
                    <Td className="whitespace-nowrap">{row.departTime}</Td>
                    <Td sticky="right">
                      <div className="flex items-center gap-3">
                        <Button variant="text" disabled={row.hasOrder === false} onPress={() => onAction({ kind: 'shift-detail', tab, row })}>{t('shiftDeployment.table.viewDetail')}</Button>
                        {tab === 'mainline' && canCancel && (row.orderStatus === 'PENDING' || row.orderStatus === 'PROCESSING') ? (
                          <Button hierarchy="danger" variant="text" onPress={() => onAction({ kind: 'shift-cancel', row })}>{t('shiftDeployment.table.cancel')}</Button>
                        ) : null}
                      </div>
                    </Td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <StickyColumnScrollbar targetRef={scrollRef} />
      </div>
      {rows.length > 0 ? (
        <div className="shrink-0 px-3 py-2">
          <Pagination
            page={paged.page}
            total={rows.length}
            pageSize={paged.pageSize}
            pageSizes={paged.pageSizes}
            onChange={paged.setPage}
            onPageSizeChange={paged.setPageSize}
            showQuickJump
          />
        </div>
      ) : null}

      {full ? (
        <FullscreenTrips
          scheduleName={scheduleName}
          pendingName={pendingName}
          mainline={mainline}
          maintenance={maintenance}
          onClose={() => setFull(false)}
        />
      ) : null}
    </section>
  );
}

/** 目前班表（進行中）＋待審核申請標籤（設計稿 .cur） */
function CurrentScheduleChips({ scheduleName, pendingName }: { scheduleName: string; pendingName: string | null }) {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="text-body-xs text-text-tertiary">{t('shiftDeployment.table.currentSchedule')}</span>
      <span className="whitespace-nowrap rounded-lg bg-gray-400/20 px-2 py-1 text-body-s-bold text-text-primary">
        {t('shiftDeployment.table.scheduleRunning', { name: scheduleName })}
      </span>
      {pendingName ? (
        <>
          <span className="h-3.5 w-px bg-border-quaternary" aria-hidden />
          <span className="text-body-xs text-text-tertiary">{t('shiftDeployment.table.pendingReview')}</span>
          <span className="whitespace-nowrap rounded-lg bg-amber-500/25 px-2 py-1 text-body-s-bold text-text-primary">
            {pendingName}
          </span>
        </>
      ) : null}
    </div>
  );
}

/**
 * 全螢幕「當日班次總覽」（設計稿 .full）：黑底全版，正線、整備兩欄各一張表＋分頁。
 * 這裡只看不操作，沒有操作欄。Esc 或「離開全螢幕」關閉。
 */
function FullscreenTrips({
  scheduleName,
  pendingName,
  mainline,
  maintenance,
  onClose,
}: {
  scheduleName: string;
  pendingName: string | null;
  mainline: ShiftRow[];
  maintenance: ShiftRow[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('shiftDeployment.table.fullTitle')}
      className="fixed inset-0 z-50 flex flex-col gap-4 bg-black-100 p-4"
    >
      <div className="flex items-center gap-3 px-2">
        <h2 className="flex-1 text-body-m text-text-primary">{t('shiftDeployment.table.fullTitle')}</h2>
        <CurrentScheduleChips scheduleName={scheduleName} pendingName={pendingName} />
        <Button hierarchy="subordinate" variant="tonal" leadingIcon={<Minimize />} onPress={onClose}>
          {t('shiftDeployment.table.exitFullscreen')}
        </Button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        <FullColumn title={t('shiftDeployment.table.tabMainline')} rows={mainline} withTaskType={false} />
        <FullColumn title={t('shiftDeployment.table.tabMaintenance')} rows={maintenance} withTaskType />
      </div>
    </div>,
    document.body,
  );
}

function FullColumn({ title, rows, withTaskType }: { title: string; rows: ShiftRow[]; withTaskType: boolean }) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  // 跟主表格同一套：每欄依可用高度自動算列數，分頁列固定在底部
  const fit = useFitPageSize(scrollRef);
  const { page, pageSize, pageSizes, pageRows, setPage, setPageSize } = usePagedRows(rows, fit);
  const columnCount = withTaskType ? 6 : 5;

  return (
    <section className="flex min-h-0 flex-col gap-2 rounded-2xl bg-surface-background p-3">
      <h3 className="mb-2 mt-1 text-body-m text-text-primary">{title}</h3>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={scrollRef} className={`min-h-0 flex-1 overflow-auto ${STICKY_SCROLL_CONTAINER_CLASS}`}>
          <table className="t3-table w-max min-w-full border-separate border-spacing-0 text-left">
            <thead>
              <tr>
                <Th sticky="left">{t('shiftDeployment.table.tripCode')}</Th>
                {withTaskType ? <Th>{t('shiftDeployment.table.taskType')}</Th> : null}
                <Th>{t('shiftDeployment.table.vehicle')}</Th>
                <Th>{t('shiftDeployment.table.routeProgress')}</Th>
                <Th>{t('shiftDeployment.table.shiftStatus')}</Th>
                <Th>{t('shiftDeployment.table.departTime')}</Th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr data-empty>
                  <td colSpan={columnCount} className="py-10 text-center text-text-quaternary">
                    {t('shiftDeployment.table.empty')}
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => (
                  <tr key={row.shiftKey} data-delay={isDelayed(row) || undefined} data-done={isDone(row) || undefined}>
                    <Td sticky="left">{row.tripCode}</Td>
                    {withTaskType ? <Td>{maintTaskText(row.maintTypeLabel, t)}</Td> : null}
                    <Td>{row.vehicleCode}</Td>
                    <Td><div className="w-[300px]"><ShiftRouteTrack row={row} /></div></Td>
                    <Td><StatusTag label={row.statusLabel} /></Td>
                    <Td className="whitespace-nowrap">{row.departTime}</Td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <StickyColumnScrollbar targetRef={scrollRef} />
      </div>
      {rows.length > 0 ? (
        <Pagination
          page={page}
          total={rows.length}
          pageSize={pageSize}
          pageSizes={pageSizes}
          onChange={setPage}
          onPageSizeChange={setPageSize}
          showQuickJump
        />
      ) : null}
    </section>
  );
}

function isDelayed(row: ShiftRow): boolean {
  return isDelayedStatusLabel(row.statusLabel);
}

function isDone(row: ShiftRow): boolean {
  return isDoneStatusLabel(row.statusLabel);
}

function StatusTag({ label }: { label: string }) {
  const { t } = useTranslation();
  return <DeployTag tone={tripStatusTone(label)}>{statusText(label, t)}</DeployTag>;
}

const STICKY_CLASS = { left: 'sticky left-0 t3-table__sticky', right: 'sticky right-0 t3-table__sticky' } as const;

function Th({
  children,
  className = '',
  sticky,
}: {
  children: ReactNode;
  className?: string;
  sticky?: 'left' | 'right';
}) {
  return (
    // 表頭固定在上；固定欄的表頭再壓在其他表頭上面
    <th className={`sticky top-0 whitespace-nowrap ${sticky ? `${STICKY_CLASS[sticky]} z-[3]` : 'z-[2]'} ${className}`}>
      {children}
    </th>
  );
}

function Td({
  children,
  className = '',
  sticky,
}: {
  children: ReactNode;
  className?: string;
  sticky?: 'left' | 'right';
}) {
  return (
    <td className={`align-middle ${sticky ? `${STICKY_CLASS[sticky]} z-[1]` : ''} ${className}`}>
      {children}
    </td>
  );
}
