import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TrackDiagnostics, TrackIssue } from '../utils/trackDiagnostics'
import { IconButton } from '../../../components/ui';

type Props = {
  diagnostics: TrackDiagnostics
  onLocate: (areaId: string, facilityId: string) => void
  onClose: () => void
}

const SEVERITY_DOT: Record<TrackIssue['severity'], string> = {
  error: 'bg-status-error',
  warn: 'bg-status-warning',
}

/**
 * 軌道檢查清單：整張圖裡圖面位置與現場座標對不上的軌道。
 *
 * 平常不需要看——載入時能自動修的都修掉了。這裡只列修完之後還對不上、機器又看不出誰對誰錯的，
 * 每一筆寫清楚差多少、為什麼、該怎麼處理，點一下就定位到那塊軌道。
 */
export function TrackDiagnosticsPanel({ diagnostics, onLocate, onClose }: Props) {
  const { t } = useTranslation()
  const { issues } = diagnostics
  return (
    <div
      role="dialog"
      aria-label={t('mapFenceExt.trackDiag.title')}
      data-testid="track-diagnostics-panel"
      className="absolute right-4 top-2 z-40 w-[min(26rem,calc(100%-2rem))] max-h-[70%] overflow-y-auto rounded-lg border border-border-quaternary bg-zinc-900/95 shadow-2xl backdrop-blur"
    >
      <div className="sticky top-0 flex items-center justify-between border-b border-border-quaternary bg-surface-primary px-3 py-2">
        <div className="text-body-xs-bold text-text-primary">
          {t('mapFenceExt.trackDiag.title')}
          <span className="ml-2 font-normal text-text-tertiary">
            {issues.length === 0
              ? t('mapFenceExt.trackDiag.allOk')
              : t('mapFenceExt.trackDiag.issuesCount', { count: issues.length })}
          </span>
        </div>
        <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={onClose} label={t('common.close')} icon={<X />} />
      </div>
      {issues.length === 0 ? (
        <p className="px-3 py-4 text-body-xs text-text-tertiary">
          {t('mapFenceExt.trackDiag.allOkBody')}
        </p>
      ) : (
        <ul className="divide-y divide-zinc-800">
          {issues.map((issue) => (
            <li key={issue.key}>
              <button
                type="button"
                onClick={() => onLocate(issue.areaId, issue.facilityId)}
                className="block w-full px-3 py-2.5 text-left hover:bg-zinc-800/70"
              >
                <div className="flex items-center gap-2">
                  <span className={`size-2 shrink-0 rounded-full ${SEVERITY_DOT[issue.severity]}`} />
                  <span className="text-body-xs-bold text-text-primary">{issue.title}</span>
                </div>
                <p className="mt-1 text-body-xs text-text-tertiary">{issue.detail}</p>
                <p className="mt-1 text-body-xs text-text-theme-light">{issue.suggestion}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
