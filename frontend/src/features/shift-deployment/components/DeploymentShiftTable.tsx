import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ShiftDeploymentAction, ShiftListTab, ShiftRow } from '../types';
import { ShiftRouteTrack } from './ShiftRouteTrack';
import { Button, Tabs, tabPanelProps } from '../../../components/ui';
import { useAuth } from '../../access-control/AuthContext';

export function DeploymentShiftTable({
  scheduleName,
  mainline,
  maintenance,
  onAction,
}: {
  scheduleName: string;
  mainline: ShiftRow[];
  maintenance: ShiftRow[];
  onAction: (action: ShiftDeploymentAction) => void;
}) {
  const { t } = useTranslation();
  // 權限表「班表部署 → 撤銷申請」：取消班次（後端 order/cancel 同一個權限擋）
  const canCancel = useAuth().can('operations.shift-deployment.revoke');
  const [tab, setTab] = useState<ShiftListTab>('mainline');
  const rows = tab === 'mainline' ? mainline : maintenance;

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-quaternary bg-surface-popup">
      {/* 工具列照設計稿（Figma 班表部署管理「班次表」）：高 46、左右內距 12；頁籤維持 Tabs 規格 84×32 */}
      <div className="flex h-11.5 shrink-0 items-end justify-between gap-3 border-b border-border-quaternary px-3">
        <Tabs
          idBase="deployment-shift"
          label="班次類別"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'mainline', label: t('shiftDeployment.table.tabMainline') },
            { id: 'maintenance', label: t('shiftDeployment.table.tabMaintenance') },
          ]}
        />
        <div className="self-center text-body-xs text-text-tertiary">
          {t('shiftDeployment.table.currentSchedule')}{' '}
          <span className="text-text-primary">{scheduleName}</span>
        </div>
      </div>

      <div {...tabPanelProps('deployment-shift', tab)} className="min-h-0 flex-1 overflow-auto">
        <table className="t3-table w-full min-w-[980px] border-collapse text-left text-body-s">
          <thead className="sticky top-0 bg-surface-secondary text-body-xs text-text-tertiary">
            <tr>
              {tab === 'mainline' ? (
                <>
                  <Th>{t('shiftDeployment.table.tripCode')}</Th>
                  <Th>{t('shiftDeployment.table.direction')}</Th>
                  <Th>{t('shiftDeployment.table.vehicle')}</Th>
                  <Th className="min-w-[280px]">{t('shiftDeployment.table.routeProgress')}</Th>
                  <Th>{t('shiftDeployment.table.shiftStatus')}</Th>
                  <Th>{t('shiftDeployment.table.departTime')}</Th>
                  <Th>{t('shiftDeployment.table.actions')}</Th>
                </>
              ) : (
                <>
                  <Th>{t('shiftDeployment.table.taskCode')}</Th>
                  <Th>{t('shiftDeployment.table.assignedVehicle')}</Th>
                  <Th>{t('shiftDeployment.table.maintItem')}</Th>
                  <Th>{t('shiftDeployment.table.progressStatus')}</Th>
                  <Th>{t('shiftDeployment.table.expectedComplete')}</Th>
                  <Th>{t('shiftDeployment.table.actions')}</Th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-text-quaternary">
                  {t('shiftDeployment.table.empty')}
                </td>
              </tr>
            ) : tab === 'mainline' ? (
              rows.map((row, index) => (
                <tr
                  key={row.shiftKey}
                  className="border-b border-border-disabled"
                  style={{ backgroundColor: index % 2 === 1 ? 'rgba(255,255,255,0.02)' : undefined }}
                >
                  <Td className="font-semibold text-text-primary">{row.tripCode}</Td>
                  <Td className="text-text-secondary">{row.directionLabel}</Td>
                  <Td className="text-text-primary">{row.vehicleCode}</Td>
                  <Td>
                    <ShiftRouteTrack row={row} />
                  </Td>
                  <Td>
                    <StatusPill row={row} />
                  </Td>
                  <Td className="whitespace-nowrap text-text-tertiary">{row.departTime}</Td>
                  <Td>
                    <div className="flex items-center gap-3">
                      <Button variant="text" onPress={() => onAction({ kind: 'shift-detail', tab, row })}>{t('shiftDeployment.table.viewDetail')}</Button>
                      {canCancel && (row.orderStatus === 'PENDING' || row.orderStatus === 'PROCESSING') ? (
                        <Button hierarchy="danger" variant="text" onPress={() => onAction({ kind: 'shift-cancel', row })}>{t('shiftDeployment.table.cancel')}</Button>
                      ) : null}
                    </div>
                  </Td>
                </tr>
              ))
            ) : (
              rows.map((row, index) => (
                <tr
                  key={row.shiftKey}
                  className="border-b border-border-disabled"
                  style={{ backgroundColor: index % 2 === 1 ? 'rgba(255,255,255,0.02)' : undefined }}
                >
                  <Td className="font-semibold text-text-primary">{row.tripCode}</Td>
                  <Td className="text-text-primary">{row.vehicleCode}</Td>
                  <Td className="text-text-secondary">{row.maintTypeLabel ?? '—'}</Td>
                  <Td>
                    <StatusPill row={row} />
                  </Td>
                  <Td className="whitespace-nowrap text-text-tertiary">{row.departTime}</Td>
                  <Td>
                    <Button variant="text" onPress={() => onAction({ kind: 'shift-detail', tab, row })}>{t('shiftDeployment.table.viewDetail')}</Button>
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Th({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <th className={`whitespace-nowrap px-3 py-2.5 font-medium ${className}`}>{children}</th>
  );
}

function Td({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <td className={`px-3 py-2 align-middle ${className}`}>{children}</td>;
}

function StatusPill({ row }: { row: ShiftRow }) {
  return (
    <span
      className="inline-flex rounded-full px-2.5 py-0.5 text-body-xs-bold"
      style={{ backgroundColor: row.statusBg, color: row.statusColor }}
    >
      {row.statusLabel}
    </span>
  );
}
