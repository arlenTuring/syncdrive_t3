import { CalendarDays, Clock } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import './ensureAuthLogsI18n';
import { CustomDateTimePanel } from '../features/shift-records/components/CustomDateTimePanel';
import { TimePickerPanel } from '../features/time-templates/components/TimeOfDayPicker';
import { AnchoredPopover } from '../lib/AnchoredPopover';
import { cn, fieldClass, type FieldSize, PLACEHOLDER_TEXT_CLASS, TRIGGER_ICON_CLASS } from './ui';

type Kind = 'date' | 'time' | 'datetime-local';
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> & {
  type: Kind;
  /** 給了就用系統統一的輸入框外觀，className 只放排版；不給＝沿用呼叫端自己的樣式（舊寫法） */
  size?: FieldSize;
  /** 不顯示右側的日曆／時鐘圖示（例如兩個欄位共用一個外框時，由外框放一個圖示） */
  hideIcon?: boolean;
};

const pad = (value: number) => String(value).padStart(2, '0');

function parse(value: string, kind: Kind): Date | null {
  const date = new Date();
  if (kind === 'date') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
  }
  if (kind === 'time') {
    const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
    if (!match) return null;
    date.setHours(Number(match[1]), Number(match[2]), Number(match[3] ?? 0), 0);
    return date;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value);
  return match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6] ?? 0))
    : null;
}

function format(value: Date, kind: Kind, seconds: boolean): string {
  const ymd = `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  if (kind === 'date') return ymd;
  const hms = `${pad(value.getHours())}:${pad(value.getMinutes())}${seconds ? `:${pad(value.getSeconds())}` : ''}`;
  return kind === 'time' ? hms : `${ymd}T${hms}`;
}

function displayDateTimeValue(value: string, kind: Kind): string {
  if (!value) return '';
  return kind === 'datetime-local' ? value.replace('T', ' ') : value;
}

/** 只選時與分：不需要日期，用時段模板同一個時間面板 */
function TimeOnlyPanel({ value, onConfirm }: { value: Date | null; onConfirm: (next: Date) => void }) {
  const [hour, setHour] = useState(value?.getHours() ?? 0);
  const [minute, setMinute] = useState(value?.getMinutes() ?? 0);
  return (
    <TimePickerPanel
      hour={hour}
      minute={minute}
      second={0}
      showSeconds={false}
      onHourChange={setHour}
      onMinuteChange={setMinute}
      onConfirm={() => {
        const next = new Date();
        next.setHours(hour, minute, 0, 0);
        onConfirm(next);
      }}
    />
  );
}

/** 日期／時間輸入的網站深色面板；值格式維持原生 input 契約。 */
export function SiteDateTimeInput({
  type,
  value,
  onChange,
  disabled,
  className = '',
  size,
  min,
  max,
  step,
  name,
  id,
  title,
  placeholder,
  hideIcon = false,
  'aria-label': ariaLabel,
}: Props) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const current = String(value ?? '');
  const includeSeconds = type === 'datetime-local' || current.split(':').length > 2 || Number(step) <= 1;
  const timeOnly = type === 'time' && !includeSeconds;
  const emit = (nextDate: Date) => {
    let next = format(nextDate, type, includeSeconds);
    if (typeof min === 'string' && next < min) next = min;
    if (typeof max === 'string' && next > max) next = max;
    const target = { value: next, name } as HTMLInputElement;
    onChange?.({ target, currentTarget: target } as ChangeEvent<HTMLInputElement>);
    setOpen(false);
    triggerRef.current?.focus();
  };
  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-site-datetime-value={current}
        onClick={() => setOpen((currentOpen) => !currentOpen)}
        className={cn(size ? fieldClass({ size, fullWidth: false }) : 'disabled:cursor-not-allowed disabled:opacity-50', 'flex min-w-0 items-center justify-between gap-2 text-left', className)}
      >
        <span className={cn('min-w-0 whitespace-nowrap tabular-nums', !current && PLACEHOLDER_TEXT_CLASS)}>{displayDateTimeValue(current, type) || placeholder || (type === 'time' ? '--:--' : t('datePicker.selectDateTimePlaceholder'))}</span>
        {hideIcon ? null : timeOnly ? <Clock className={TRIGGER_ICON_CLASS} aria-hidden /> : <CalendarDays className={TRIGGER_ICON_CLASS} aria-hidden />}
      </button>
      <AnchoredPopover
        open={open}
        anchorRef={triggerRef}
        onClose={() => setOpen(false)}
        role="dialog"
        ariaLabel={ariaLabel || title || t('datePicker.selectDateTime')}
        align="start"
        // 面板頂端有 9px 的指向箭頭（DatePicker 規格 .picker-popup-arrow）
        offset={12}
        autoFocus={false}
      >
        {timeOnly ? (
          <TimeOnlyPanel key={current} value={parse(current, type)} onConfirm={emit} />
        ) : (
          <CustomDateTimePanel key={`${type}-${current}`} value={parse(current, type)} onConfirm={emit} />
        )}
      </AnchoredPopover>
      {name ? <input type="hidden" name={name} value={current} /> : null}
    </>
  );
}
