import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { Badge, type BadgeTone } from '../../components/ui';
import { translateSeverityLabel } from './translateEventDisplay';

/** 即時事件清單與事件類型管理共用的標籤：系統 Badge，等級對照到狀態語意 */

const SEVERITY_TONE: Record<string, BadgeTone> = {
  CRITICAL: 'error',
  WARNING: 'warning',
  INFO: 'neutral',
};

export function SeverityBadge({ severity }: { severity: string }) {
  const { i18n } = useTranslation();
  return (
    <Badge tone={SEVERITY_TONE[severity] ?? 'neutral'} className="min-w-[3.5rem] justify-center">
      {translateSeverityLabel(severity, i18n.language)}
    </Badge>
  );
}

export function ReportStatusBadge({ reported }: { reported: boolean }) {
  const { t } = useTranslation();
  return reported
    ? <Badge tone="neutral">{t('eventLog.reportStatus.reported')}</Badge>
    : <Badge tone="theme">{t('eventLog.reportStatus.unreported')}</Badge>;
}
