import { i18n } from '../../components/ensureAuthLogsI18n';

/** 嚴重度的顯示名稱（依設計稿：INFO 顯示為「一般」） */
export const SEVERITY_VALUES = ['CRITICAL', 'WARNING', 'INFO'] as const;

export function getSeverityLabel(severity: string): string {
  if (severity === 'CRITICAL') return i18n.t('eventLog.severity.CRITICAL');
  if (severity === 'WARNING') return i18n.t('eventLog.severity.WARNING');
  if (severity === 'INFO') return i18n.t('eventLog.severity.INFO');
  return severity;
}

export function getSeverityOptions() {
  return [
    { value: 'CRITICAL', label: i18n.t('eventLog.severity.CRITICAL') },
    { value: 'WARNING', label: i18n.t('eventLog.severity.WARNING') },
    { value: 'INFO', label: i18n.t('eventLog.severity.INFO') },
  ] as const;
}

/** SOP 連結只接受 http／https，避免 javascript: 之類的網址 */
export function isHttpUrl(text: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(text).protocol);
  } catch {
    return false;
  }
}
