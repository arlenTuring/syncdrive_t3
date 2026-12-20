import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import DashboardEditor from '../../dashboard'
import { DataManagementPanel } from './DataManagementPanel'
import { SystemUpdatePanel } from './SystemUpdatePanel'
import { Tabs, tabPanelProps } from '../../../components/ui';
import { useAuth } from '../../access-control/AuthContext'

export type AdvancedManagementSection = 'dashboard' | 'data' | 'update'

export function AdvancedManagementPanel({
  initialSection = 'dashboard',
}: {
  initialSection?: AdvancedManagementSection
}) {
  const { t } = useTranslation()
  // 儀表板編輯器只給有編輯權限的人（BUG-083：檢視人員看得到新增、刪除平面與進入編輯）
  const { can, user } = useAuth()
  const canEditDashboard = can('dashboard.dashboard.edit')
  // 系統資料更新會更新整套系統：只給最高管理員（後端也再檢查一次）
  const isSuperAdmin = Boolean(user?.roles.some((role) => role.code === 'SUPER_ADMIN'))
  const sections: AdvancedManagementSection[] = [
    ...(canEditDashboard ? (['dashboard'] as const) : []),
    'data',
    ...(isSuperAdmin ? (['update'] as const) : []),
  ]
  const [picked, setSection] = useState<AdvancedManagementSection>(initialSection)
  const section = sections.includes(picked) ? picked : sections[0]

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-quaternary bg-surface-sub-background">
      <div className="flex shrink-0 border-b border-border-quaternary bg-surface-sub-background px-3 pt-2">
        <Tabs
          idBase="advanced-management"
          value={section}
          onChange={setSection}
          items={sections.map((id) => ({ id, label: t(`systemFoundation.advanced.${id}`) }))}
        />
      </div>
      <div {...tabPanelProps('advanced-management', section)} className="min-h-0 flex-1 overflow-hidden">
        {section === 'dashboard' ? (
          <DashboardEditor />
        ) : section === 'update' ? (
          <SystemUpdatePanel />
        ) : <DataManagementPanel />}
      </div>
    </div>
  )
}
