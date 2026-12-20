import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SegmentedControl } from '../../../components/ui'

type UpdatePage = 'install' | 'simulator' | 'check'
const PAGES: UpdatePage[] = ['install', 'simulator', 'check']

/**
 * 系統資料更新：主機上的更新代理提供的同一套更新器畫面（系統更新、測試安裝、系統檢查），
 * 經後端轉送、只限最高管理員。單開的安裝更新器照舊可以用。
 * 換頁只改網址的 #，畫面不重新載入，進行中的工作不會斷。
 */
export function SystemUpdatePanel() {
  const { t, i18n } = useTranslation()
  const [page, setPage] = useState<UpdatePage>('install')
  const src = `/syncdrive-api/system-update/ui/?embed=1&lang=${encodeURIComponent(i18n.language)}#${page}`

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-3">
      <div className="flex shrink-0 items-center">
        <SegmentedControl
          label={t('systemFoundation.advanced.update')}
          value={page}
          onChange={setPage}
          options={PAGES.map((id) => ({ id, label: t(`systemFoundation.advanced.updatePages.${id}`) }))}
        />
      </div>
      <iframe
        title={t('systemFoundation.advanced.update')}
        src={src}
        className="min-h-0 w-full flex-1 rounded-xl border border-border-quaternary bg-surface-background"
      />
    </div>
  )
}
