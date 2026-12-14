import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import i18n from '../../../i18n';
import { zhOperations } from '../../../i18n/locales/sections/operations.zh';

export type DeployTagTone = 'ok' | 'late' | 'review' | 'notYet' | 'gray' | 'reject' | 'run';

/** 設計稿 .tg-*：底色（狀態色 20～25%）與圓點色 */
const TONE: Record<DeployTagTone, { bg: string; dot: string }> = {
  ok: { bg: 'bg-emerald-400/20', dot: 'bg-emerald-400' },
  late: { bg: 'bg-yellow-400/20', dot: 'bg-status-warning' },
  review: { bg: 'bg-orange-400/20', dot: 'bg-orange-400' },
  notYet: { bg: 'bg-transparent ring-1 ring-inset ring-text-quaternary', dot: 'bg-text-quaternary' },
  gray: { bg: 'bg-gray-400/20', dot: 'bg-text-tertiary' },
  reject: { bg: 'bg-red-500/25', dot: 'bg-status-error' },
  run: { bg: 'bg-blue-500/25', dot: 'bg-link-theme-filled-hover' },
};

/**
 * 班表部署管理的狀態標籤（設計稿 .tag）：高 26、圓角 8、內距 4／8、粗體小字白字；
 * dot＝左邊 7px 圓點（執行班表卡的「進行中」「審核階段」）。表格裡的班次狀態不帶點。
 */
export function DeployTag({ tone, dot = false, children }: { tone: DeployTagTone; dot?: boolean; children: ReactNode }) {
  const palette = TONE[tone];
  return (
    <span className={`inline-flex h-6.5 shrink-0 items-center gap-0.5 whitespace-nowrap rounded-lg px-2 py-1 text-body-s-bold text-text-primary ${palette.bg}`}>
      {dot ? (
        <span className="grid h-2 w-3 shrink-0 place-items-center" aria-hidden>
          <span className={`size-1.75 rounded-full ${palette.dot}`} />
        </span>
      ) : null}
      {children}
    </span>
  );
}

const CANON = zhOperations.shiftDeploymentExt.canonicalStatus;
const STATUS_KEY: Record<string, string> = {
  [CANON.onTime]: 'onTime',
  [CANON.completed]: 'completed',
  [CANON.faulted]: 'faulted',
  [CANON.reassigned]: 'reassigned',
  [CANON.expired]: 'expired',
  [CANON.cancelled]: 'cancelled',
  [CANON.notDeparted]: 'notDeparted',
  [CANON.inProgress]: 'inProgress',
  [CANON.inReview]: 'inReview',
  [CANON.active]: 'active',
  [CANON.currentSchedule]: 'currentSchedule',
  [CANON.noActiveSchedule]: 'noActiveSchedule',
  [CANON.normalOperation]: 'normalOperation',
  [CANON.degradedOperation]: 'degradedOperation',
};

const DELAY_REGEX = new RegExp(`^${CANON.delayPrefix.replace('+', '\\+')}(\\d+)${CANON.delaySuffix}$`);
const MAINT_KEY_BY_ZH = new Map<string, string>(
  Object.entries(zhOperations.vehicleRunSchedule.cardNames).map(([key, zhWord]) => [zhWord, key]),
);

export function statusText(label: string, t: TFunction = i18n.t.bind(i18n)): string {
  const delay = DELAY_REGEX.exec(label);
  if (delay) return t('shiftDeployment.statusText.delayMinutes', { minutes: Number(delay[1]) });
  const key = STATUS_KEY[label];
  return key ? t(`shiftDeployment.statusText.${key}`) : label;
}

export function levelText(raw: string, t: TFunction = i18n.t.bind(i18n)): string {
  const match = /^Level\s+(\d+)$/i.exec(raw.trim());
  if (match) return t('shiftDeploymentExt.levelN', { level: match[1] });
  return raw;
}

export function maintTaskText(raw: string | undefined, t: TFunction = i18n.t.bind(i18n)): string {
  if (!raw) return '—';
  const key = MAINT_KEY_BY_ZH.get(raw.trim());
  return key ? t(`vehicleRunSchedule.cardNames.${key}`) : raw;
}

export function isDelayedStatusLabel(label: string): boolean {
  return DELAY_REGEX.test(label) || label.includes(CANON.delayedBackend) || label.startsWith(CANON.delayPrefix);
}

export function isDoneStatusLabel(label: string): boolean {
  return (
    label === CANON.completed
    || label === CANON.reassigned
    || label === CANON.expired
    || label === CANON.cancelled
    || label === CANON.endedBackend
  );
}

export function tripStatusTone(label: string): DeployTagTone {
  if (isDelayedStatusLabel(label)) return 'late';
  if (label === CANON.notDeparted || label === CANON.pendingBackend) return 'notYet';
  if (label === CANON.faulted || label === CANON.cancelled) return 'reject';
  if (label === CANON.completed || label === CANON.endedBackend || label === CANON.reassigned || label === CANON.expired) return 'gray';
  if (label === CANON.onTime) return 'ok';
  if (label === CANON.inProgress) return 'run';
  return 'gray';
}
