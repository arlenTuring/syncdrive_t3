import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SiteDateTimeInput } from '../../components/SiteDateTimeInput';
import { Dialog, ErrorLine, GhostButton, PrimaryButton } from '../media-groups/dialogs';
import { Checkbox } from '../media-groups/widgets';
import type { Weekly } from './api';
import { dayTimeErrors, sortWeekly, WEEKDAYS, weekdayLabel } from './draft';
import { Button, IconButton } from '../../components/ui';

type Row = { key: number; value: string };
let nextKey = 1;

/**
 * 「設定時間」：週一到週日勾選，每天可新增、修改、刪除多個時間。
 * 在這裡的修改只存在這個對話框；取消全部丟掉，確定才回寫主表單（依時間排序）。
 */
export function WeeklyTimesDialog({ value, onClose, onConfirm }: { value: Weekly; onClose: () => void; onConfirm: (weekly: Weekly) => void }) {
  const { t } = useTranslation();
  const [days, setDays] = useState<Record<string, Row[] | undefined>>(() =>
    Object.fromEntries(WEEKDAYS.filter((day) => value[day]?.length).map((day) => [day, value[day].map((time) => ({ key: nextKey++, value: time }))])),
  );
  const [touched, setTouched] = useState(false);
  const enabled = WEEKDAYS.filter((day) => days[day]);
  const errors = Object.fromEntries(enabled.map((day) => [day, dayTimeErrors(days[day]!.map((row) => row.value))]));
  const emptyDay = enabled.find((day) => !days[day]!.length);
  const hasError = !enabled.length || Boolean(emptyDay) || enabled.some((day) => errors[day].some(Boolean));

  const setDay = (day: string, rows: Row[] | undefined) => setDays((current) => ({ ...current, [day]: rows }));
  const confirm = () => {
    setTouched(true);
    if (hasError) return;
    onConfirm(sortWeekly(Object.fromEntries(enabled.map((day) => [day, days[day]!.map((row) => row.value)]))));
  };

  return (
    <Dialog
      title={t('mediaSchedules.setTimesBtn')}
      width="max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <GhostButton onClick={onClose}>{t('mediaGroups.cancel')}</GhostButton>
          <PrimaryButton onClick={confirm} disabled={touched && hasError}>{t('mediaGroups.confirm')}</PrimaryButton>
        </>
      }
    >
      <p className="mb-4 text-body-s text-text-tertiary">{t('mediaSchedules.weeklyDialogHint')}</p>
      <div className="space-y-3">
        {WEEKDAYS.map((day) => {
          const rows = days[day];
          const dayLabel = weekdayLabel(day);
          return (
            <div key={day} className="rounded-xl bg-surface-secondary px-4 py-3">
              <div className="flex items-center gap-3">
                <Checkbox checked={Boolean(rows)} onChange={() => setDay(day, rows ? undefined : [{ key: nextKey++, value: '' }])} label={t('mediaSchedules.dayPlayAria', { day: dayLabel })} />
                <span className="w-12 text-text-primary">{dayLabel}</span>
                {rows ? (
                  <Button variant="text" className="ml-auto" aria-label={t('mediaSchedules.dayAddTimeAria', { day: dayLabel })} leadingIcon={<Plus />} onPress={() => setDay(day, [...rows, { key: nextKey++, value: '' }])}>
                    {t('mediaSchedules.addTimeBtn')}
                  </Button>
                ) : null}
              </div>
              {rows ? (
                <div className="mt-3 flex flex-wrap gap-3 pl-10">
                  {rows.map((row, index) => {
                    const error = errors[day][index];
                    const show = error && (touched || row.value);
                    return (
                      <div key={row.key} className="flex flex-col">
                        <div className={`flex items-center gap-1 rounded-lg border px-2 ${show ? 'border-status-error' : 'border-border-tertiary'}`}>
                          <SiteDateTimeInput
                            type="time"
                            step={60}
                            value={row.value}
                            aria-label={t('mediaSchedules.dayNthTimeAria', { day: dayLabel, index: index + 1 })}
                            onChange={(event) => setDay(day, rows.map((item) => (item.key === row.key ? { ...item, value: event.target.value.slice(0, 5) } : item)))}
                            className="h-9 w-24 text-text-primary"
                          />
                          <IconButton size="small" hierarchy="subordinate" variant="standard" label={t('mediaSchedules.deleteDayNthTimeAria', { day: dayLabel, index: index + 1 })} icon={<X />} onPress={() => setDay(day, rows.filter((item) => item.key !== row.key))} />
                        </div>
                        {show ? <span className="mt-1 text-body-xs text-status-error-emphasis" role="alert">{error}</span> : null}
                      </div>
                    );
                  })}
                  {!rows.length ? <span className="text-body-s text-status-error-emphasis">{touched ? t('mediaSchedules.dayNeedsAtLeastOneTime') : t('mediaSchedules.noTimeAddedYet')}</span> : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {touched && !enabled.length ? <ErrorLine text={t('mediaSchedules.chooseAtLeastOneDay')} /> : null}
    </Dialog>
  );
}
