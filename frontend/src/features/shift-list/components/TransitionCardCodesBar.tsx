import { Lightbulb } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { MaintenanceSectionCodeBySection, MaintenanceSectionCodeKey } from '../utils/maintenanceSectionCode';
import {
  TRANSITION_CARD_CODE_KEYS,
  emptyTransitionCardCodes,
  findCardCodeConfigIssues,
  isTransitionCardCodeRequired,
  isValidCardCode,
  normalizeCardCode,
  type TransitionCardCodeKey,
  type TransitionCardCodes,
} from '../utils/cardCode';
import { Button, cn, fieldClass } from '../../../components/ui';

/**
 * 路線群組步驟的「過渡卡代號」：入場、出場、暫停／停留各一個 1～2 個大寫英文字母。
 * 班次代號＝代號＋列號＋計畫開始 HHMM（例 IN020830），規則見 utils/cardCode.ts。
 *
 * 待命不在這裡：它是整備區塊，用整備任務步驟的代號。舊班表沒有這一欄時照舊代號顯示並標示待補設定，
 * 使用者按「開始設定」才改用新規則。
 */
export function TransitionCardCodesBar({
  codes,
  onChange,
  maintenanceSkipped,
  sectionCodes,
  sectionEnabled,
  routeCodes,
}: {
  codes: TransitionCardCodes | null;
  onChange: (next: TransitionCardCodes) => void;
  maintenanceSkipped: boolean;
  sectionCodes: MaintenanceSectionCodeBySection | null;
  sectionEnabled: Partial<Record<MaintenanceSectionCodeKey, boolean>>;
  routeCodes: ReadonlyArray<string | null | undefined>;
}) {
  const { t } = useTranslation();

  if (!codes) {
    return (
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-warning-light bg-status-warning-light px-4 py-3"
        data-transition-card-codes="pending"
      >
        <div className="text-body-s text-status-warning">
          <span className="font-medium">{t('wizardsExt.shiftWizard.transitionCodes.pendingTitle')}</span>
          <span className="text-status-warning">
            {t('wizardsExt.shiftWizard.transitionCodes.pendingBody')}
          </span>
        </div>
        <Button hierarchy="subordinate" variant="outlined" onPress={() => onChange(emptyTransitionCardCodes())}>
          {t('wizardsExt.shiftWizard.transitionCodes.startSetup')}
        </Button>
      </div>
    );
  }

  const issues = findCardCodeConfigIssues({
    sectionCodes,
    sectionEnabled,
    transitionCodes: codes,
    maintenanceSkipped,
    routeCodes,
  });
  const issuesFor = (key: TransitionCardCodeKey) => issues.filter((issue) => issue.key === key);

  return (
    <div className="rounded-xl bg-surface-secondary px-5 py-4" data-transition-card-codes="set">
      <h3 className="text-body-m-bold text-text-primary">{t('wizardsExt.shiftWizard.transitionCodes.title')}</h3>
      <div
        className="mt-4 grid gap-2 rounded-lg bg-surface-primary px-4 py-2.5 text-body-s text-text-secondary md:grid-cols-2"
        title={t('wizardsExt.shiftWizard.transitionCodes.standbyHintTitle')}
      >
        <p className="flex items-center gap-1.5">
          <Lightbulb className="size-3.5 shrink-0 text-text-tertiary" aria-hidden />
          {t('wizardsExt.shiftWizard.transitionCodes.ruleInputLeft')}
          <span className="text-text-disabled" aria-hidden>｜</span>
          {t('wizardsExt.shiftWizard.transitionCodes.ruleInputRight')}
        </p>
        <p className="flex items-center gap-1.5">
          <Lightbulb className="size-3.5 shrink-0 text-text-tertiary" aria-hidden />
          {t('wizardsExt.shiftWizard.transitionCodes.ruleTripLeft')}
          <span className="text-text-disabled" aria-hidden>｜</span>
          {t('wizardsExt.shiftWizard.transitionCodes.ruleTripRight')}
        </p>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {TRANSITION_CARD_CODE_KEYS.map((key) => {
          const displayLabel = t(`wizardsExt.shiftWizard.transitionCodes.key.${key}.label`);
          const ariaBaseLabel =
            key === 'hold'
              ? t('wizardsExt.shiftWizard.transitionCodes.key.hold.rawLabel')
              : displayLabel;
          const desc = t(`wizardsExt.shiftWizard.transitionCodes.key.${key}.desc`);
          const value = codes[key];
          const required = isTransitionCardCodeRequired(key, maintenanceSkipped);
          const fieldIssues = issuesFor(key);
          return (
            <label key={key} className="block min-w-0">
              <span className="mb-2 flex items-center px-1 text-body-s text-text-secondary" title={desc}>
                {required ? <span className="text-status-error-emphasis">*</span> : null}
                {displayLabel}
              </span>
              <input
                type="text"
                value={value}
                maxLength={4}
                onChange={(e) => onChange({ ...codes, [key]: e.target.value.toUpperCase() })}
                onBlur={() => onChange({ ...codes, [key]: normalizeCardCode(value) })}
                placeholder={t('wizardsExt.shiftWizard.inputPlaceholder')}
                aria-label={t('wizardsExt.shiftWizard.transitionCodes.codeAria', { label: ariaBaseLabel })}
                aria-invalid={fieldIssues.length > 0}
                data-transition-code={key}
                className={cn(fieldClass({ size: 'md', invalid: fieldIssues.length > 0 }), 'uppercase')}
              />
              <span className="mt-1.5 block px-1 text-body-xs text-text-tertiary">
                {t('wizardsExt.shiftWizard.transitionCodes.previewPrefix', {
                  value: isValidCardCode(normalizeCardCode(value))
                    ? `${normalizeCardCode(value)}011030`
                    : t('wizardsExt.shiftWizard.transitionCodes.notEntered'),
                })}
              </span>
              {fieldIssues.map((issue) => (
                <span key={issue.message} className="mt-1 block text-body-xs text-status-error-emphasis" data-transition-code-issue={key}>
                  {issue.message}
                </span>
              ))}
            </label>
          );
        })}
      </div>
      {issues.filter((issue) => !issue.key).map((issue) => (
        <p key={issue.message} className="mt-2 text-body-xs text-status-error-emphasis">
          {issue.message}
        </p>
      ))}
    </div>
  );
}
