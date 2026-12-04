import type { ReactNode } from 'react';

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

/** 班次狀態文字對應的標籤色：準點綠、延誤黃、未發車灰框、完成灰、故障／取消紅、執行中藍 */
export function tripStatusTone(label: string): DeployTagTone {
  if (/延/.test(label)) return 'late';
  if (/未發車|未開始/.test(label)) return 'notYet';
  if (/故障|取消|失敗/.test(label)) return 'reject';
  if (/完成/.test(label)) return 'gray';
  if (/準/.test(label)) return 'ok';
  if (/執行|行駛|進行/.test(label)) return 'run';
  return 'gray';
}
