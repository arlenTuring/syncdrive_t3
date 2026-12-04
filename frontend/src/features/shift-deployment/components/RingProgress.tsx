type RingProgressProps = {
  value: number;
  caption: string;
};

/**
 * 達成進度圓環（設計稿 .ring）：110×110、半徑 48、線寬 8；
 * 底圈灰 35%、進度主題藍；中間「達成進度／數字／%」三行。
 */
export function RingProgress({ value, caption }: RingProgressProps) {
  const size = 110;
  const stroke = 8;
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.min(1, Math.max(0, value / 100));
  const display = Number.isInteger(value) ? String(value) : value.toFixed(1);

  return (
    <div className="relative size-[110px] shrink-0">
      <svg viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-gray-400)"
          strokeOpacity={0.35}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--link-theme-filled)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circumference * pct} ${circumference}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-body-s-bold text-text-secondary">{caption}</span>
        <span className="text-headline-3 text-text-primary">{display}</span>
        <span className="text-body-xs text-text-tertiary">%</span>
      </div>
    </div>
  );
}
