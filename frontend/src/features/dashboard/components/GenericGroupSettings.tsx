import { SiteSelect } from '../../../components/SiteSelect';
import { useState } from 'react';
import { Plus, Trash2, GripVertical, ChevronUp, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  CanvasElementProps,
  GenericGroupConfig,
  GroupArrangeMode,
  GroupConditionOperator,
  GroupDataSource,
  GroupFieldCondition,
  GroupPriorityRule,
  GroupTemplateCondition,
  GroupTemplateDef,
  GroupValidityRule,
  FreshnessPolicy,
} from '../types';
import { createGroupTemplate, duplicateGroupTemplate } from '../utils/groupTemplateEdit';
import { DataSourceIdSelect } from '../elements/DataSourceIdSelect';
import { POST_PROCESSOR_DEFINITIONS, getPostProcessorDefinition } from '../hooks/useShiftSourcePostProcessors';
import { Button, Checkbox, IconButton, Radio } from '../../../components/ui';

const inputCls = `w-full bg-surface-secondary border border-border-quaternary rounded-md px-2 py-1 text-text-primary text-body-xs
  focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/20 transition-colors`;
const selectCls = `w-full bg-surface-secondary border border-border-quaternary rounded-md px-1.5 py-1 text-text-primary text-body-xs
  focus:outline-none focus:border-purple-500 transition-colors cursor-pointer`;

const OPERATORS: GroupConditionOperator[] = [
  'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'not_contains', 'empty', 'not_empty', 'before_now', 'after_now',
];
const OPERATOR_DEFAULT_LABEL: Record<GroupConditionOperator, string> = {
  eq: '等於', neq: '不等於', gt: '大於', gte: '大於等於', lt: '小於', lte: '小於等於',
  contains: '包含', not_contains: '不包含', empty: '為空', not_empty: '不為空',
  before_now: '早於現在', after_now: '晚於現在',
};
const NO_VALUE_OPS = new Set<GroupConditionOperator>(['empty', 'not_empty', 'before_now', 'after_now']);

function Section({ title, children, hint }: { title: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="pt-3 border-t border-border-quaternary space-y-2">
      <div className="text-caption-2 uppercase text-purple-400">{title}</div>
      {hint && <p className="text-caption-2 text-text-quaternary">{hint}</p>}
      {children}
    </div>
  );
}

function ConditionRow({
  condition, onChange, onRemove,
}: {
  condition: GroupFieldCondition;
  onChange: (c: GroupFieldCondition) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-1">
      <input
        value={condition.field}
        onChange={e => onChange({ ...condition, field: e.target.value })}
        placeholder={t('dashboardExt.genericGroup.fieldPlaceholder', { defaultValue: '欄位' })}
        className={`${inputCls} flex-[1.2]`}
      />
      <SiteSelect
        value={condition.operator}
        onChange={e => onChange({ ...condition, operator: e.target.value as GroupConditionOperator })}
        className={`${selectCls} flex-1`}
      >
        {OPERATORS.map(op => (
          <option key={op} value={op}>
            {t(`dashboardExt.genericGroup.ops.${op}`, { defaultValue: OPERATOR_DEFAULT_LABEL[op] })}
          </option>
        ))}
      </SiteSelect>
      {!NO_VALUE_OPS.has(condition.operator) && (
        <input
          value={condition.value ?? ''}
          onChange={e => onChange({ ...condition, value: e.target.value })}
          placeholder={t('dashboardExt.genericGroup.valuePlaceholder', { defaultValue: '值' })}
          className={`${inputCls} flex-1`}
        />
      )}
      <IconButton size="small" hierarchy="danger" variant="standard" onPress={onRemove} label={t('common.delete')} icon={<Trash2 />} />
    </div>
  );
}

// ─── 資料來源 ────────────────────────────────────────────────────────────────

function SourceEditor({
  source, onUpdate, onRemove,
}: {
  source: GroupDataSource;
  onUpdate: (p: Partial<GroupDataSource>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const postDef = getPostProcessorDefinition(source.postProcessId);
  const localizedPostLabel = (id: string, fallback: string) =>
    id === 'shift.mainline_live_merge'
      ? t('dashboardExt.dataBinding.postProcessMainlineLabel', { defaultValue: fallback })
      : fallback;
  const localizedPostDesc = (id: string, fallback: string) =>
    id === 'shift.mainline_live_merge'
      ? t('dashboardExt.dataBinding.postProcessMainlineDesc', { defaultValue: fallback })
      : fallback;

  return (
    <div className="rounded-lg border border-border-quaternary bg-surface-secondary p-2 space-y-2">
      <div className="flex items-center gap-1.5">
        <IconButton
          size="small"
          hierarchy="subordinate"
          variant="standard"
          onPress={() => setOpen(v => !v)}
          label={
            open
              ? t('dashboardExt.genericGroup.collapse', { defaultValue: '收合' })
              : t('dashboardExt.genericGroup.expand', { defaultValue: '展開' })
          }
          icon={open ? <ChevronUp /> : <ChevronDown />}
          aria-expanded={open}
        />
        <input
          value={source.label ?? source.id}
          onChange={e => onUpdate({ label: e.target.value })}
          placeholder={source.id}
          className={`${inputCls} flex-1 font-bold`}
        />
        <span className="text-caption-2 text-text-disabled font-mono">{source.id}</span>
        <IconButton size="small" hierarchy="danger" variant="standard" onPress={onRemove} label={t('common.delete')} icon={<Trash2 />} />
      </div>
      {open && (
        <div className="space-y-2 pl-4">
          <div>
            <label className="block text-caption-2 text-text-quaternary mb-0.5">
              {t('dashboardExt.genericGroup.postProcess', { defaultValue: '後處理' })}
            </label>
            <SiteSelect
              value={source.postProcessId ?? ''}
              onChange={e => onUpdate({ postProcessId: e.target.value || undefined })}
              className={selectCls}
            >
              <option value="">{t('dashboardExt.genericGroup.postProcessNone', { defaultValue: '不使用' })}</option>
              {POST_PROCESSOR_DEFINITIONS.map(item => (
                <option key={item.id} value={item.id}>{localizedPostLabel(item.id, item.label)}</option>
              ))}
              {source.postProcessId && !postDef && (
                <option value={source.postProcessId}>
                  {t('dashboardExt.genericGroup.postProcessUnknown', { id: source.postProcessId, defaultValue: `設定問題：未知處理器 ${source.postProcessId}` })}
                </option>
              )}
            </SiteSelect>
            <p className={`mt-1 text-caption-2 ${source.postProcessId && !postDef ? 'text-status-warning' : 'text-text-quaternary'}`}>
              {source.postProcessId
                ? (postDef
                    ? localizedPostDesc(postDef.id, postDef.description)
                    : t('dashboardExt.genericGroup.postProcessMissingHint', { id: source.postProcessId, defaultValue: `找不到處理器「${source.postProcessId}」，執行時不會套用。` }))
                : t('dashboardExt.genericGroup.postProcessDirectHint', { defaultValue: '直接使用來源回傳的資料列。' })}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <DataSourceIdSelect
                value={source.dataSourceId ?? ''}
                onChange={v => onUpdate({ dataSourceId: v })}
                kind="sql"
              />
            </div>
            <div>
              <label className="block text-caption-2 text-text-quaternary mb-0.5">
                {t('dashboardExt.genericGroup.updateStrategy', { defaultValue: '更新策略' })}
              </label>
              <SiteSelect
                value={source.freshnessPolicy ?? 'auto'}
                onChange={e => onUpdate({ freshnessPolicy: e.target.value as FreshnessPolicy })}
                className={selectCls}
              >
                <option value="auto">{t('dashboardExt.genericGroup.optAuto', { defaultValue: '自動' })}</option>
                <option value="live">{t('dashboardExt.genericGroup.optLive', { defaultValue: '即時（MQTT）' })}</option>
                <option value="on_change">{t('dashboardExt.genericGroup.optOnChange', { defaultValue: '有變更就更新' })}</option>
                <option value="interval">{t('dashboardExt.genericGroup.optInterval', { defaultValue: '定時輪詢' })}</option>
                <option value="once">{t('dashboardExt.genericGroup.optOnce', { defaultValue: '僅載入一次' })}</option>
              </SiteSelect>
            </div>
          </div>
          <div>
            <label className="block text-caption-2 text-text-quaternary mb-0.5">
              {t('dashboardExt.genericGroup.sqlQuery', { defaultValue: 'SQL 查詢' })}
            </label>
            <textarea
              value={source.sqlQuery ?? ''}
              onChange={e => onUpdate({ sqlQuery: e.target.value })}
              rows={3}
              className={`${inputCls} font-mono resize-y`}
              placeholder="SELECT ..."
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="block text-caption-2 text-text-quaternary mb-0.5">
                {t('dashboardExt.genericGroup.itemIdField', { defaultValue: '項目識別欄位' })}
              </label>
              <input value={source.itemIdField ?? ''} onChange={e => onUpdate({ itemIdField: e.target.value })} placeholder="order_id" className={inputCls} />
            </div>
            <div>
              <label className="block text-caption-2 text-text-quaternary mb-0.5">
                {t('dashboardExt.genericGroup.contentVersionField', { defaultValue: '內容版本欄位' })}
              </label>
              <input value={source.contentVersionField ?? ''} onChange={e => onUpdate({ contentVersionField: e.target.value })} placeholder="updated_at" className={inputCls} />
            </div>
            <div>
              <label className="block text-caption-2 text-text-quaternary mb-0.5">
                {t('dashboardExt.genericGroup.validStartField', { defaultValue: '有效開始欄位' })}
              </label>
              <input
                value={source.validStartField ?? ''}
                onChange={e => onUpdate({ validStartField: e.target.value })}
                placeholder={t('dashboardExt.genericGroup.optionalEmpty', { defaultValue: '（可留空）' })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-caption-2 text-text-quaternary mb-0.5">
                {t('dashboardExt.genericGroup.validEndField', { defaultValue: '有效結束欄位' })}
              </label>
              <input
                value={source.validEndField ?? ''}
                onChange={e => onUpdate({ validEndField: e.target.value })}
                placeholder={t('dashboardExt.genericGroup.optionalNoAutoEnd', { defaultValue: '（可留空，不自動判斷結束）' })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-caption-2 text-text-quaternary mb-0.5">
                {t('dashboardExt.genericGroup.invalidStatusField', { defaultValue: '失效狀態欄位' })}
              </label>
              <input value={source.invalidStatusField ?? ''} onChange={e => onUpdate({ invalidStatusField: e.target.value })} placeholder="status" className={inputCls} />
            </div>
            <div>
              <label className="block text-caption-2 text-text-quaternary mb-0.5">
                {t('dashboardExt.genericGroup.invalidStatusValues', { defaultValue: '失效狀態值（逗號分隔）' })}
              </label>
              <input
                value={(source.invalidStatusValues ?? []).join(',')}
                onChange={e => onUpdate({ invalidStatusValues: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })}
                placeholder="CANCELLED,ENDED"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-caption-2 text-text-quaternary mb-0.5">
                {t('dashboardExt.genericGroup.defaultPriority', { defaultValue: '預設優先程度' })}
              </label>
              <input
                type="number"
                value={source.defaultPriority ?? 0}
                onChange={e => onUpdate({ defaultPriority: Number(e.target.value) || 0 })}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className="block text-caption-2 text-text-quaternary mb-0.5">
              {t('dashboardExt.genericGroup.fieldAliases', { defaultValue: '欄位別名（來源欄位=樣板欄位，逗號分隔多組）' })}
            </label>
            <input
              value={Object.entries(source.fieldAliases ?? {}).map(([k, v]) => `${k}=${v}`).join(',')}
              onChange={e => {
                const aliases: Record<string, string> = {};
                for (const pair of e.target.value.split(',')) {
                  const [k, v] = pair.split('=').map(s => s.trim());
                  if (k && v) aliases[k] = v;
                }
                onUpdate({ fieldAliases: aliases });
              }}
              placeholder="order_id=item_id"
              className={`${inputCls} font-mono`}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 優先程度規則 ────────────────────────────────────────────────────────────

function PriorityRuleRow({
  rule, sourceIds, onUpdate, onRemove, onMove,
}: {
  rule: GroupPriorityRule;
  sourceIds: string[];
  onUpdate: (p: Partial<GroupPriorityRule>) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const { t } = useTranslation();
  const conditions = rule.conditions ?? [];
  return (
    <div className="rounded-lg border border-border-quaternary bg-surface-secondary p-2 space-y-1.5">
      <div className="flex items-center gap-1.5">
        <GripVertical size={11} className="text-text-disabled" />
        <input
          value={rule.label ?? ''}
          onChange={e => onUpdate({ label: e.target.value })}
          placeholder={t('dashboardExt.genericGroup.ruleNamePlaceholder', { defaultValue: '規則名稱' })}
          className={`${inputCls} flex-1`}
        />
        <SiteSelect
          value={rule.sourceId ?? ''}
          onChange={e => onUpdate({ sourceId: e.target.value || undefined })}
          className={`${selectCls} w-24`}
        >
          <option value="">{t('dashboardExt.genericGroup.allSources', { defaultValue: '全部來源' })}</option>
          {sourceIds.map(id => <option key={id} value={id}>{id}</option>)}
        </SiteSelect>
        <label className="text-caption-2 text-text-quaternary">
          {t('dashboardExt.genericGroup.priorityValue', { defaultValue: '優先值' })}
        </label>
        <input
          type="number"
          value={rule.priority}
          onChange={e => onUpdate({ priority: Number(e.target.value) || 0 })}
          className={`${inputCls} w-16`}
        />
        <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={() => onMove(-1)} label={t('dashboardExt.genericGroup.moveUp', { defaultValue: '上移' })} icon={<ChevronUp />} />
        <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={() => onMove(1)} label={t('dashboardExt.genericGroup.moveDown', { defaultValue: '下移' })} icon={<ChevronDown />} />
        <IconButton size="small" hierarchy="danger" variant="standard" onPress={onRemove} label={t('common.delete')} icon={<Trash2 />} />
      </div>
      <div className="space-y-1 pl-4">
        {conditions.map((c, i) => (
          <ConditionRow
            key={i}
            condition={c}
            onChange={next => onUpdate({ conditions: conditions.map((cc, ii) => ii === i ? next : cc) })}
            onRemove={() => onUpdate({ conditions: conditions.filter((_, ii) => ii !== i) })}
          />
        ))}
        <Button hierarchy="subordinate" variant="text" leadingIcon={<Plus />} onPress={() => onUpdate({ conditions: [...conditions, { field: '', operator: 'eq', value: '' }] })}>
          {t('dashboardExt.genericGroup.addConditionAll', { defaultValue: '加條件（符合全部才命中）' })}
        </Button>
      </div>
    </div>
  );
}

// ─── 樣板清單 ────────────────────────────────────────────────────────────────

function TemplateRow({
  tpl, onUpdate, onRemove, onDuplicate, onSetDefault,
}: {
  tpl: GroupTemplateDef;
  onUpdate: (p: Partial<GroupTemplateDef>) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onSetDefault: () => void;
}) {
  const { t } = useTranslation();
  const conditions = tpl.conditions ?? [];
  const dupLabel = t('common.duplicate');
  return (
    <div className="rounded-lg border border-border-quaternary bg-surface-secondary p-2 space-y-1.5">
      <div className="flex items-center gap-1.5">
        <input value={tpl.name} onChange={e => onUpdate({ name: e.target.value })} className={`${inputCls} flex-1 font-bold`} />
        <label className="flex items-center gap-1 text-caption-2 text-text-quaternary whitespace-nowrap">
          <Radio checked={!!tpl.isDefault} onChange={onSetDefault} />
          {t('dashboardExt.genericGroup.defaultRadio', { defaultValue: '預設' })}
        </label>
        <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={onDuplicate} title={dupLabel} label={dupLabel} icon={<Plus />} />
        <IconButton size="small" hierarchy="danger" variant="standard" onPress={onRemove} label={t('common.delete')} icon={<Trash2 />} />
      </div>
      <div className="space-y-1 pl-4">
        <div className="text-caption-2 text-text-quaternary">
          {t('dashboardExt.genericGroup.matchConditionsHint', { defaultValue: '符合以下條件時使用（都沒設定就當預設）：' })}
        </div>
        {conditions.map((c, i) => (
          <ConditionRow
            key={i}
            condition={c as GroupTemplateCondition}
            onChange={next => onUpdate({ conditions: conditions.map((cc, ii) => ii === i ? next : cc) })}
            onRemove={() => onUpdate({ conditions: conditions.filter((_, ii) => ii !== i) })}
          />
        ))}
        <Button hierarchy="subordinate" variant="text" leadingIcon={<Plus />} onPress={() => onUpdate({ conditions: [...conditions, { field: '', operator: 'eq', value: '' }] })}>
          {t('dashboardExt.genericGroup.addCondition', { defaultValue: '加條件' })}
        </Button>
      </div>
    </div>
  );
}

// ─── 主元件 ──────────────────────────────────────────────────────────────────

export function GenericGroupSettings({
  el, onUpdate,
}: {
  el: CanvasElementProps;
  onUpdate: (p: Partial<CanvasElementProps>) => void;
}) {
  const { t } = useTranslation();
  const config: GenericGroupConfig = el.genericGroup ?? {};
  const enabled = !!config.enabled;

  const patch = (p: Partial<GenericGroupConfig>) => onUpdate({ genericGroup: { ...config, ...p } });

  const sources = config.sources ?? [];
  const priorityRules = config.priorityRules ?? [];
  const validityRules = config.validityRules ?? [];
  const sortRules = config.sortRules ?? [];
  const templates = config.templates ?? [];
  const capacity = config.capacityConfig ?? { capacity: el.slotCount ?? 6 };
  const transition = config.transitionConfig ?? { type: 'flip-up' };

  return (
    <div className="pt-3 border-t border-purple-500/20 space-y-2">
      <label className="flex items-center gap-2 text-body-xs text-text-secondary cursor-pointer">
        <Checkbox checked={enabled} onCheckedChange={e => patch({ enabled: e })} />
        <span className="font-bold">
          {t('dashboardExt.genericGroup.enableToggle', { defaultValue: '啟用泛用群組（多來源／優先程度／多樣板）' })}
        </span>
      </label>
      <p className="text-caption-2 text-text-quaternary">
        {t('dashboardExt.genericGroup.enableHint', {
          defaultValue: '關閉時群組維持原本行為（單一資料來源＋單一樣板）。開啟後下面的資料來源清單取代上方的單一資料綁定，樣板清單取代單一子畫布範本。',
        })}
      </p>

      {enabled && (
        <>
          <Section
            title={t('dashboardExt.genericGroup.sourcesSection', { count: sources.length, defaultValue: `資料來源（${sources.length}）` })}
            hint={t('dashboardExt.genericGroup.sourcesHint', { defaultValue: '每個來源各自管連線、載入、失敗與更新時間；查詢失敗不會清空其他來源的資料。' })}
          >
            {sources.map((s, i) => (
              <SourceEditor
                key={s.id}
                source={s}
                onUpdate={p => patch({ sources: sources.map((ss, ii) => ii === i ? { ...ss, ...p } : ss) })}
                onRemove={() => patch({ sources: sources.filter((_, ii) => ii !== i) })}
              />
            ))}
            <Button
              hierarchy="subordinate"
              variant="outlined"
              className="w-full"
              leadingIcon={<Plus />}
              onPress={() => patch({
                sources: [...sources, { id: `source-${Date.now()}`, label: t('dashboardExt.genericGroup.newSourceLabel', { defaultValue: '新來源' }) }],
              })}
            >
              {t('dashboardExt.genericGroup.addSource', { defaultValue: '新增資料來源' })}
            </Button>
          </Section>

          <Section
            title={t('dashboardExt.genericGroup.identitySection', { defaultValue: '項目識別' })}
            hint={t('dashboardExt.genericGroup.identityHint', { defaultValue: '不同來源預設不互相覆蓋（唯一鍵＝來源＋項目 ID）。只有明確設定合併欄位才會跨來源合併成同一筆。' })}
          >
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-caption-2 text-text-quaternary mb-0.5">
                  {t('dashboardExt.genericGroup.groupDefaultIdField', { defaultValue: '群組預設識別欄位' })}
                </label>
                <input value={config.itemIdField ?? ''} onChange={e => patch({ itemIdField: e.target.value })} placeholder="id" className={inputCls} />
              </div>
              <div>
                <label className="block text-caption-2 text-text-quaternary mb-0.5">
                  {t('dashboardExt.genericGroup.crossSourceMergeField', { defaultValue: '跨來源合併欄位（選填）' })}
                </label>
                <input value={config.mergeIdField ?? ''} onChange={e => patch({ mergeIdField: e.target.value || undefined })} placeholder="vehicle_code" className={inputCls} />
              </div>
            </div>
          </Section>

          <Section
            title={t('dashboardExt.genericGroup.validitySection', { count: validityRules.length, defaultValue: `有效性規則（${validityRules.length}）` })}
            hint={t('dashboardExt.genericGroup.validityHint', { defaultValue: '命中即視為失效（可切換成「視為有效」白名單規則）。計畫結束時間到了不會自動失效，除非在這裡設規則。' })}
          >
            {validityRules.map((r, i) => (
              <div key={r.id} className="flex items-center gap-1.5 rounded-lg border border-border-quaternary bg-surface-secondary p-1.5">
                <SiteSelect
                  value={r.effect ?? 'invalid'}
                  onChange={e => patch({ validityRules: validityRules.map((rr, ii) => ii === i ? { ...rr, effect: e.target.value as 'invalid' | 'valid' } : rr) })}
                  className={`${selectCls} w-20`}
                >
                  <option value="invalid">{t('dashboardExt.genericGroup.hitInvalid', { defaultValue: '命中→失效' })}</option>
                  <option value="valid">{t('dashboardExt.genericGroup.hitValid', { defaultValue: '命中→有效' })}</option>
                </SiteSelect>
                <ConditionRow
                  condition={r}
                  onChange={next => patch({ validityRules: validityRules.map((rr, ii) => ii === i ? { ...rr, ...next } as GroupValidityRule : rr) })}
                  onRemove={() => patch({ validityRules: validityRules.filter((_, ii) => ii !== i) })}
                />
              </div>
            ))}
            <Button hierarchy="subordinate" variant="outlined" className="w-full" leadingIcon={<Plus />} onPress={() => patch({ validityRules: [...validityRules, { id: `vr-${Date.now()}`, field: '', operator: 'eq', value: '', effect: 'invalid' }] })}>
              {t('dashboardExt.genericGroup.addValidityRule', { defaultValue: '新增有效性規則' })}
            </Button>
          </Section>

          <Section
            title={t('dashboardExt.genericGroup.prioritySection', { count: priorityRules.length, defaultValue: `優先程度規則（${priorityRules.length}）` })}
            hint={t('dashboardExt.genericGroup.priorityHint', { defaultValue: '由上而下第一條命中的規則決定；都沒命中用來源或群組的預設優先程度。' })}
          >
            {priorityRules.map((r, i) => (
              <PriorityRuleRow
                key={r.id}
                rule={r}
                sourceIds={sources.map(s => s.id)}
                onUpdate={p => patch({ priorityRules: priorityRules.map((rr, ii) => ii === i ? { ...rr, ...p } : rr) })}
                onRemove={() => patch({ priorityRules: priorityRules.filter((_, ii) => ii !== i) })}
                onMove={dir => {
                  const j = i + dir;
                  if (j < 0 || j >= priorityRules.length) return;
                  const next = [...priorityRules];
                  [next[i], next[j]] = [next[j], next[i]];
                  patch({ priorityRules: next });
                }}
              />
            ))}
            <div className="grid grid-cols-2 gap-1.5">
              <Button hierarchy="subordinate" variant="outlined" className="w-full" leadingIcon={<Plus />} onPress={() => patch({ priorityRules: [...priorityRules, { id: `pr-${Date.now()}`, priority: 0, conditions: [] }] })}>
                {t('dashboardExt.genericGroup.addPriorityRule', { defaultValue: '新增優先程度規則' })}
              </Button>
              <div>
                <label className="block text-caption-2 text-text-quaternary mb-0.5">
                  {t('dashboardExt.genericGroup.fallbackPriority', { defaultValue: '沒有規則命中時的預設優先程度' })}
                </label>
                <input type="number" value={config.defaultPriority ?? 0} onChange={e => patch({ defaultPriority: Number(e.target.value) || 0 })} className={inputCls} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-caption-2 text-text-tertiary cursor-pointer pt-1">
              <Checkbox checked={!!config.preemptEqualPriority} onCheckedChange={e => patch({ preemptEqualPriority: e })} />
              {t('dashboardExt.genericGroup.preemptEqual', { defaultValue: '同優先程度時，較新的項目可以搶占（預設關閉，避免畫面抖動）' })}
            </label>
          </Section>

          <Section
            title={t('dashboardExt.genericGroup.arrangeSection', { defaultValue: '可見卡片排列' })}
            hint={t('dashboardExt.genericGroup.arrangeHint', { defaultValue: '決定卡片選進畫面後的位置。卡片只是換位置時會平移過去，不會當成換卡翻頁。' })}
          >
            <SiteSelect
              value={config.arrangeMode ?? 'priority'}
              onChange={e => patch({ arrangeMode: e.target.value as GroupArrangeMode })}
              className={selectCls}
            >
              <option value="priority">{t('dashboardExt.genericGroup.arrangePriority', { defaultValue: '優先程度高者在前' })}</option>
              <option value="sort">{t('dashboardExt.genericGroup.arrangeSort', { defaultValue: '選卡後依排序欄位排列' })}</option>
              <option value="keep">{t('dashboardExt.genericGroup.arrangeKeep', { defaultValue: '保留既有位置' })}</option>
            </SiteSelect>
          </Section>

          <Section
            title={t('dashboardExt.genericGroup.tieSortSection', { defaultValue: '同優先次排序' })}
            hint={t('dashboardExt.genericGroup.tieSortHint', { defaultValue: '優先程度相同時依此欄位排序；再相同則維持目前位置。' })}
          >
            <div className="grid grid-cols-2 gap-1.5">
              <input
                value={sortRules[0]?.field ?? ''}
                onChange={e => patch({ sortRules: [{ field: e.target.value, direction: sortRules[0]?.direction ?? 'asc' }] })}
                placeholder={t('dashboardExt.genericGroup.sortFieldPlaceholder', { defaultValue: '欄位（如 depart_at）' })}
                className={inputCls}
              />
              <SiteSelect
                value={sortRules[0]?.direction ?? 'asc'}
                onChange={e => patch({ sortRules: [{ field: sortRules[0]?.field ?? '', direction: e.target.value as 'asc' | 'desc' }] })}
                className={selectCls}
              >
                <option value="asc">{t('dashboardExt.genericGroup.sortAsc', { defaultValue: '升冪' })}</option>
                <option value="desc">{t('dashboardExt.genericGroup.sortDesc', { defaultValue: '降冪' })}</option>
              </SiteSelect>
            </div>
          </Section>

          <Section
            title={t('dashboardExt.genericGroup.templatesSection', { count: templates.length, defaultValue: `樣板（${templates.length}）` })}
            hint={t('dashboardExt.genericGroup.templatesHint', {
              defaultValue: '每套樣板是獨立的子元件樹，用既有拖拉編輯器設計；依條件自動選用，符合條件的第一套優先，都沒命中用「預設」那一套。要編輯內容請按上方「編輯子畫布範本」進入，進去後可在工具列切換要編輯哪一套。',
            })}
          >
            {templates.map((tpl, i) => (
              <TemplateRow
                key={tpl.id}
                tpl={tpl}
                onUpdate={p => patch({ templates: templates.map((tt, ii) => ii === i ? { ...tt, ...p } : tt) })}
                onRemove={() => {
                  if (templates.length <= 1) return;
                  patch({ templates: templates.filter((_, ii) => ii !== i) });
                }}
                onDuplicate={() => patch({ templates: [...templates, duplicateGroupTemplate(tpl)] })}
                onSetDefault={() => patch({ templates: templates.map((tt, ii) => ({ ...tt, isDefault: ii === i })) })}
              />
            ))}
            <Button hierarchy="subordinate" variant="tonal" className="w-full" leadingIcon={<Plus />} onPress={() => {
                const n = templates.length + 1;
                const created = createGroupTemplate(t('dashboardExt.genericGroup.newTemplateName', { n, defaultValue: `樣板 ${n}` }));
                patch({ templates: [...templates, { ...created, isDefault: templates.length === 0 }] });
              }}>
              {t('dashboardExt.genericGroup.addTemplate', { defaultValue: '新增樣板' })}
            </Button>
          </Section>

          <Section title={t('dashboardExt.genericGroup.capacitySection', { defaultValue: '容量與溢出' })}>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-caption-2 text-text-quaternary mb-0.5">
                  {t('dashboardExt.genericGroup.visibleCapacity', { defaultValue: '可見容量（格數）' })}
                </label>
                <input
                  type="number"
                  min={1}
                  value={capacity.capacity}
                  onChange={e => patch({ capacityConfig: { ...capacity, capacity: Math.max(1, Number(e.target.value) || 1) } })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-caption-2 text-text-quaternary mb-0.5">
                  {t('dashboardExt.genericGroup.whenUnderCapacity', { defaultValue: '資料不足時' })}
                </label>
                <SiteSelect
                  value={capacity.overflowFill ?? 'blank'}
                  onChange={e => patch({ capacityConfig: { ...capacity, overflowFill: e.target.value as 'stretch' | 'blank' } })}
                  className={selectCls}
                >
                  <option value="blank">{t('dashboardExt.genericGroup.fillBlank', { defaultValue: '保留空格' })}</option>
                  <option value="stretch">{t('dashboardExt.genericGroup.fillStretch', { defaultValue: '撐滿畫面' })}</option>
                </SiteSelect>
              </div>
            </div>
            <label className="flex items-center gap-2 text-caption-2 text-text-tertiary cursor-pointer">
              <Checkbox checked={!!capacity.showPendingCount} onCheckedChange={e => patch({ capacityConfig: { ...capacity, showPendingCount: e } })} />
              {t('dashboardExt.genericGroup.showPendingHint', { defaultValue: '顯示「還有 N 筆未顯示」提示' })}
            </label>
          </Section>

          <Section title={t('dashboardExt.genericGroup.transitionSection', { defaultValue: '換頁效果' })}>
            <div className="grid grid-cols-2 gap-1.5">
              <SiteSelect
                value={transition.type ?? 'flip-up'}
                onChange={e => patch({ transitionConfig: { ...transition, type: e.target.value as 'none' | 'fade' | 'flip-up' } })}
                className={selectCls}
              >
                <option value="flip-up">{t('dashboardExt.genericGroup.transFlipUp', { defaultValue: '向上翻頁' })}</option>
                <option value="fade">{t('dashboardExt.genericGroup.transFade', { defaultValue: '淡入位移' })}</option>
                <option value="none">{t('dashboardExt.genericGroup.transNone', { defaultValue: '無動畫' })}</option>
              </SiteSelect>
              <div>
                <label className="block text-caption-2 text-text-quaternary mb-0.5">
                  {t('dashboardExt.genericGroup.durationMsOptional', { defaultValue: '時間（毫秒，選填）' })}
                </label>
                <input
                  type="number"
                  value={transition.durationMs ?? ''}
                  onChange={e => patch({ transitionConfig: { ...transition, durationMs: e.target.value ? Number(e.target.value) : undefined } })}
                  placeholder="380"
                  className={inputCls}
                />
              </div>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}
