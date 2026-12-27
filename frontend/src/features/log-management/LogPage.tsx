import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { useAuth } from '../access-control/AuthContext';
import { translateRoleName } from '../access-control/translateAccessDisplay';
import { Toast } from '../media-groups/dialogs';
import { Badge, DataTable, ListFooter, ListState, QueryActions, RangeFilter, SelectFilter, TextFilter, type Column, type Option } from '../event-log-shared/ui';
import { useAutoApply } from '../../lib/useAutoApply';
import { formatDateTime, rangeToQuery, recentRange, timeZoneLabel, type RangeDraft } from '../event-log-shared/time';
import { exportLogs, fetchLogOptions, fetchLogs, type LogCategory, type LogItem, type LogList, type LogOptions, type LogQuery } from './api';
import { LogDetailDialog } from './LogDetailDialog';
import {
  buildOperatorFilterOptions,
  translateAccountOptionLabel,
  translateLogContent,
  translateLogError,
  translateLogOperatorName,
  translateLogOptionsList,
  translateLogResultLabel,
  translateLogTypeLabel,
} from './translateLogDisplay';

const WEEK = 7 * 86_400_000;

type Draft = { range: RangeDraft; [key: string]: string | RangeDraft };

type FieldSpec = { key: string; label: string; kind: 'select' | 'text'; options?: (o: LogOptions) => Option[]; placeholder?: string };

/** 各類日誌的篩選欄位鍵名（後端會拒絕不適用的條件，所以只送這裡列出的） */
const FIELD_KEYS: Record<LogCategory, readonly string[]> = {
  system: ['operator', 'actionType', 'result', 'keyword'],
  operations: ['actionType', 'vehicleCode', 'operator', 'result'],
  permissions: ['account', 'role', 'changeType', 'targetType'],
  authentication: ['account', 'eventType', 'ip'],
};

function emptyDraft(category: LogCategory, tz: string): Draft {
  const draft: Draft = { range: recentRange(WEEK, tz) };
  for (const key of FIELD_KEYS[category]) draft[key] = '';
  return draft;
}

/**
 * 日誌管理模組的四個子頁共用這一個頁面（各自的篩選、權限與 API）。日誌唯讀：沒有修改或刪除功能。
 * 預設最近 7 天、每頁 20 筆，按時間＋編號降冪；查詢條件一變就套用，回到第 1 頁。
 */
export function LogPage({ category }: { category: LogCategory }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const auth = useAuth();
  const [options, setOptions] = useState<LogOptions | null>(null);
  const tz = options?.timeZone ?? 'Asia/Taipei';
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(category, 'Asia/Taipei'));
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [applied, setApplied] = useState<LogQuery | null>(null);
  const [resets, setResets] = useState(0);
  const [page, setPage] = useState(1);
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc');
  const [data, setData] = useState<LogList | null>(null);
  const [settled, setSettled] = useState({ key: '', error: '' });
  const [reloadTick, setReloadTick] = useState(0);
  const [detail, setDetail] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error'; id: number } | null>(null);

  const fields = useMemo<FieldSpec[]>(() => {
    if (category === 'system') {
      return [
        { key: 'operator', label: t('eventLog.logs.filterUser'), kind: 'select', options: (o) => buildOperatorFilterOptions(o, lang) },
        { key: 'actionType', label: t('eventLog.logs.filterLogType'), kind: 'select', options: (o) => translateLogOptionsList(o.systemActions, 'action', lang) },
        { key: 'result', label: t('eventLog.logs.filterResult'), kind: 'select', options: (o) => translateLogOptionsList(o.results, 'result', lang) },
        { key: 'keyword', label: t('eventLog.logs.filterKeyword'), kind: 'text', placeholder: t('eventLog.logs.keywordPlaceholder') },
      ];
    }
    if (category === 'operations') {
      return [
        { key: 'actionType', label: t('eventLog.logs.filterActionType'), kind: 'select', options: (o) => translateLogOptionsList(o.operationActions, 'action', lang) },
        { key: 'vehicleCode', label: t('eventLog.logs.filterVehicle'), kind: 'text', placeholder: t('eventLog.logs.vehiclePlaceholder') },
        { key: 'operator', label: t('eventLog.logs.filterOperator'), kind: 'select', options: (o) => buildOperatorFilterOptions(o, lang) },
        { key: 'result', label: t('eventLog.logs.filterResult'), kind: 'select', options: (o) => translateLogOptionsList(o.results, 'result', lang) },
      ];
    }
    if (category === 'permissions') {
      return [
        { key: 'account', label: t('eventLog.logs.filterRelatedUser'), kind: 'select', options: (o) => o.accounts.map((a) => ({ value: a.id, label: translateAccountOptionLabel(a, lang) })) },
        { key: 'role', label: t('eventLog.logs.filterRole'), kind: 'select', options: (o) => o.roles.map((r) => ({ value: r.id, label: translateRoleName(r.name, null, lang) })) },
        { key: 'changeType', label: t('eventLog.logs.filterChangeType'), kind: 'select', options: (o) => translateLogOptionsList(o.changeTypes, 'changeType', lang) },
        { key: 'targetType', label: t('eventLog.logs.filterTargetType'), kind: 'select', options: (o) => translateLogOptionsList(o.permissionTargets, 'permTarget', lang) },
      ];
    }
    return [
      { key: 'account', label: t('eventLog.logs.filterAccount'), kind: 'text', placeholder: t('eventLog.logs.accountPlaceholder') },
      { key: 'eventType', label: t('eventLog.logs.filterRecordType'), kind: 'select', options: (o) => translateLogOptionsList(o.loginTypes, 'loginType', lang) },
      { key: 'ip', label: t('eventLog.logs.filterSourceIp'), kind: 'text' },
    ];
  }, [category, t, lang]);

  const scopeHint =
    category === 'system'
      ? t('eventLog.logs.scopeHintSystem')
      : category === 'operations'
        ? t('eventLog.logs.scopeHintOperations')
        : null;

  const toQuery = (d: Draft, timeZone: string): { query: LogQuery } | { error: string } => {
    const range = rangeToQuery(d.range, timeZone);
    if ('error' in range) return { error: range.error };
    const query: LogQuery = { from: range.from, to: range.to };
    for (const key of FIELD_KEYS[category]) {
      const value = String(d[key] ?? '').trim();
      if (value) query[key] = value;
    }
    return { query };
  };

  useEffect(() => {
    const controller = new AbortController();
    void fetchLogOptions(controller.signal)
      .then((next) => {
        setOptions(next);
        setDraft(emptyDraft(category, next.timeZone));
      })
      .catch((reason: Error) => !controller.signal.aborted && setSettled({ key: 'options', error: reason.message }));
    return () => controller.abort();
  }, [category]);

  const query = useMemo(() => (applied ? { ...applied, page, direction } : null), [applied, page, direction]);
  const requestKey = query ? `${JSON.stringify(query)}|${reloadTick}` : '';
  const loading = settled.key !== requestKey;
  const error = settled.key === requestKey || settled.key === 'options' ? settled.error : '';

  useEffect(() => {
    if (!query) return undefined;
    const controller = new AbortController();
    void fetchLogs(category, query, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        const last = Math.max(1, Math.ceil(next.total / next.pageSize));
        if (page > last) return setPage(last);
        setData(next);
        setSettled({ key: requestKey, error: '' });
      })
      .catch((reason: Error) => !controller.signal.aborted && setSettled({ key: requestKey, error: reason.message }));
    return () => controller.abort();
  }, [category, query, page, requestKey]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // 網站時區與選項到了才第一次套用（預設最近 7 天）；下拉一變就套用，文字與日期停手才套用
  const isSelect = (key: string) => fields.some((field) => field.key === key && field.kind === 'select');
  useAutoApply(() => {
    const q = toQuery(draft, tz);
    if ('error' in q) return setRangeError(q.error);
    setRangeError(null);
    setApplied(q.query);
    setPage(1);
  }, JSON.stringify(Object.entries(draft).filter(([key]) => !isSelect(key))), options ? JSON.stringify([Object.entries(draft).filter(([key]) => isSelect(key)), resets]) : '');
  const reset = () => {
    setDraft(emptyDraft(category, tz));
    setDirection('desc');
    setResets((n) => n + 1);
  };
  const doExport = async () => {
    if (!applied || exporting || !auth.require(`logs.${category}.export`)) return;
    setExporting(true);
    try {
      const result = await exportLogs(category, { ...applied, direction });
      setNotice({
        tone: 'success',
        id: Date.now(),
        text: result.total > result.exported
          ? t('eventLog.logs.exportedTruncated', { total: result.total, exported: result.exported })
          : t('eventLog.logs.exportedCount', { count: result.exported }),
      });
    } catch (reason) {
      setNotice({ tone: 'error', id: Date.now(), text: t('eventLog.logs.exportFailed', { error: translateLogError((reason as Error).message, lang) }) });
    } finally {
      setExporting(false);
    }
  };

  const columns: Column<LogItem>[] = [
    { key: 'id', header: t('eventLog.logs.colLogId'), className: 'w-32', render: (row) => <span className="font-mono text-body-xs text-text-tertiary" title={row.id}>{row.id.slice(0, 8)}</span> },
    { key: 'time', header: t('eventLog.logs.colTime'), sortKey: 'occurred_at', className: 'w-44', render: (row) => <span className="tabular-nums">{formatDateTime(row.occurredAt, tz)}</span> },
    { key: 'ip', header: t('eventLog.logs.colSourceIp'), className: 'w-32', render: (row) => row.sourceIp ?? <span className="text-text-quaternary">—</span> },
    { key: 'type', header: t('eventLog.logs.colLogType'), className: 'w-36', render: (row) => translateLogTypeLabel(row.category, row.type, row.typeLabel, lang) },
    {
      key: 'operator',
      header: category === 'authentication' ? t('eventLog.logs.colAccount') : t('eventLog.logs.colOperator'),
      className: 'w-40',
      render: (row) => {
        const operatorDisplay = translateLogOperatorName(row.operator, lang) ?? t('eventLog.logs.unknownWithId', { id: row.operator.id ?? '—' });
        return (
          <div>
            <div className="truncate">{operatorDisplay}</div>
            {row.operator.nameSource === 'current' ? <div className="text-body-xs text-text-quaternary">{t('eventLog.logs.currentNameBadge')}</div> : null}
          </div>
        );
      },
    },
    {
      key: 'content',
      header: t('eventLog.logs.colContent'),
      render: (row) => {
        const contentDisplay = translateLogContent(row, lang);
        return <div className="line-clamp-2 text-text-secondary" title={contentDisplay}>{contentDisplay}</div>;
      },
    },
    {
      key: 'result',
      header: t('eventLog.logs.colResult'),
      className: 'w-24',
      render: (row) => (
        <Badge tone={row.result === 'SUCCESS' ? 'green' : row.result === 'REJECTED' ? 'amber' : 'red'}>
          {translateLogResultLabel(row.result, row.resultLabel, lang)}
        </Badge>
      ),
    },
  ];

  const rangeText = data
    ? t('eventLog.logs.rangeFromTo', { from: formatDateTime(data.range.from, tz), to: formatDateTime(data.range.to - 1, tz) })
    : '—';

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-5 text-text-primary">
      <div className="flex flex-wrap items-end gap-3">
        <RangeFilter value={draft.range} onChange={(range) => setDraft({ ...draft, range })} timeZone={tz} error={rangeError} />
        {fields.map((field) =>
          field.kind === 'select' ? (
            <SelectFilter key={field.key} label={field.label} value={String(draft[field.key] ?? '')} onChange={(v) => setDraft({ ...draft, [field.key]: v })} options={options && field.options ? field.options(options) : []} />
          ) : (
            <TextFilter key={field.key} label={field.label} value={String(draft[field.key] ?? '')} placeholder={field.placeholder} onChange={(v) => setDraft({ ...draft, [field.key]: v })} />
          ),
        )}
        <QueryActions onReset={reset} onExport={() => void doExport()} exporting={exporting} canExport={auth.can(`logs.${category}.export`)} />
      </div>
      <p className="text-body-xs text-text-tertiary">
        {t('eventLog.logs.queryRangeReadonly', { range: rangeText, tz: timeZoneLabel(tz) })}
      </p>
      {scopeHint ? <p className="-mt-3 text-body-xs text-text-quaternary">{scopeHint}</p> : null}
      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        sort={{ by: 'occurred_at', direction }}
        onSort={() => {
          setDirection((d) => (d === 'desc' ? 'asc' : 'desc'));
          setPage(1);
        }}
        onDetail={(row) => setDetail(row.id)}
        state={<ListState loading={loading} error={error ? translateLogError(error, lang) : ''} empty={!data?.items.length} emptyText={t('eventLog.logs.emptyRange')} onRetry={() => setReloadTick((n) => n + 1)} />}
      />
      <ListFooter page={page} total={data?.total ?? 0} pageSize={data?.pageSize ?? 20} onPage={setPage} summary={data ? t('eventLog.logs.footerSummary', { total: data.total, pageSize: data.pageSize }) : ''} />
      {detail ? <LogDetailDialog category={category} id={detail} timeZone={tz} onClose={() => setDetail(null)} /> : null}
      {notice ? <Toast key={notice.id} text={notice.text} tone={notice.tone} /> : null}
    </div>
  );
}
