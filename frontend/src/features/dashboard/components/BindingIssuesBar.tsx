import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useBindingHealth } from '../context/BindingHealthContext';
import { summarizeBindingIssues } from '../template/bindingHealth';

function translateBindingSummaryText(text: string, lang: string): string {
  if (!text || !lang.toLowerCase().startsWith('en')) return text;
  let m = /^後端無法連線（(\d+)\s*處綁定）$/.exec(text);
  if (m) return `Backend unreachable (${m[1]} bindings)`;
  m = /^(\d+)\s*個資料來源無法連線$/.exec(text);
  if (m) return `${m[1]} data sources unreachable`;
  m = /^(\d+)\s*處資料連線異常$/.exec(text);
  if (m) return `${m[1]} binding connection issues`;
  return text
    .replace(/無法連線至後端（影響\s*(\d+)\s*處綁定）/g, 'Cannot reach backend (affects $1 bindings)')
    .replace(/找不到 MQTT 資料來源「([^」]+)」/g, 'MQTT data source "$1" not found')
    .replace(/找不到資料來源「([^」]+)」/g, 'Data source "$1" not found')
    .replace(/「([^」]+)」不是 SQL 類型，請在數據綁定 → SQL 分頁改選/g, '"$1" is not an SQL data source; reselect under Data Binding → SQL')
    .replace(/「([^」]+)」不是 MQTT 類型，請在數據綁定 → MQTT 分頁改選/g, '"$1" is not an MQTT data source; reselect under Data Binding → MQTT')
    .replace(/已設定 SQL 但未指定資料來源/g, 'SQL configured without data source')
    .replace(/已設定 MQTT 主題但未指定 MQTT 資料來源/g, 'MQTT topic configured without MQTT data source')
    .replace(/資料連線異常/g, 'Binding connection issue');
}

export function BindingIssuesBar() {
  const { t, i18n } = useTranslation();
  const { issues, isChecking, refresh } = useBindingHealth();
  if (issues.length === 0 && !isChecking) return null;

  const summary = summarizeBindingIssues(issues);

  return (
    <button
      type="button"
      onClick={refresh}
      title={translateBindingSummaryText(summary.tooltip, i18n.language)}
      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-status-warning-light border border-status-warning-light
                 text-status-warning text-body-xs font-bold hover:bg-status-warning-light transition-colors max-w-[280px]"
    >
      {isChecking ? <RefreshCw size={12} className="animate-spin" /> : <AlertTriangle size={12} />}
      <span className="truncate">
        {isChecking
          ? t('dashboardExt.workspace.checkingConn', { defaultValue: '檢查連線…' })
          : translateBindingSummaryText(summary.displayLabel, i18n.language)}
      </span>
    </button>
  );
}
