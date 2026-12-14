import i18n from '../../../i18n';
import { enFleetMap } from '../../../i18n/locales/sections/fleetMap.en';
import { zhFleetMap } from '../../../i18n/locales/sections/fleetMap.zh';

/**
 * 時間模板「建議車輛數」：理論下限 vs 實務建議。
 *
 * 理論：N ≥ ceil(完整交路週期 / 班距)。週期須為一整輪（各方向占用＋換線／恢復），
 * 不是單線行駛時間；填短了會低估車數、排班後班距／PPHPD 撐不住。
 *
 * 時段屬性長短：時段太短（小於週期＋一班距）時，延遲與整輪收尾更難消化，
 * 建議在理論下限上再多 1 列備援。
 */

export type FleetRowRecommend = {
  /** ceil(cycle / headway)，穩態理論下限 */
  theoreticalMin: number;
  /** 對時間線列數的建議值（理論＋短時段備援） */
  recommended: number;
  tips: string[];
};

function tipText(
  key: keyof typeof zhFleetMap.wizardsExt.timeTemplates.fleetTips,
  params?: Record<string, string | number>,
): string {
  const full = `wizardsExt.timeTemplates.fleetTips.${key}`;
  if (i18n.exists(full)) return i18n.t(full, params);
  const table = i18n.language?.startsWith('en')
    ? enFleetMap.wizardsExt.timeTemplates.fleetTips
    : zhFleetMap.wizardsExt.timeTemplates.fleetTips;
  let out: string = table[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      out = out.replaceAll(`{{${k}}}`, String(v));
    }
  }
  return out;
}

export function recommendFleetRowCount(args: {
  /** 完整交路一輪秒數（去＋回＋…，含折返空檔近似即可） */
  cycleSeconds: number;
  headwaySeconds: number;
  /** 該時間屬性覆蓋長度（秒）；可省略 */
  intervalDurationSeconds?: number | null;
}): FleetRowRecommend | null {
  const cycle = args.cycleSeconds;
  const headway = args.headwaySeconds;
  if (!(cycle > 0) || !(headway > 0)) return null;

  const theoreticalMin = Math.max(1, Math.ceil(cycle / headway));
  const tips: string[] = [
    tipText('theoretical', {
      cycle: Math.round(cycle),
      headway: Math.round(headway),
      min: theoreticalMin,
    }),
    tipText('fullCycleNote'),
  ];

  let recommended = theoreticalMin;
  const intervalSec = args.intervalDurationSeconds;
  if (intervalSec != null && intervalSec > 0) {
    const shortThreshold = cycle + headway;
    if (intervalSec < shortThreshold) {
      recommended = theoreticalMin + 1;
      tips.push(
        tipText('shortInterval', {
          interval: Math.round(intervalSec),
          threshold: Math.round(shortThreshold),
          recommended,
        }),
      );
    } else {
      tips.push(
        tipText('longInterval', {
          interval: Math.round(intervalSec),
          min: theoreticalMin,
        }),
      );
    }
  } else {
    tips.push(tipText('peakSpare'));
  }

  return { theoreticalMin, recommended, tips };
}
