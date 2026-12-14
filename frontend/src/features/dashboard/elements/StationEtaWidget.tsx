import { useEffect, useReducer, type CSSProperties, type ReactNode } from 'react';
import { BusFront, MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { StationEtaWidget } from '../types';
import { useWidgetData } from './useWidgetData';
import { useOperatingClock } from '../utils/operatingClock';
import { useIsEditMode } from '../utils/widgetEditPreview';
import { MAP_PLATFORM_THEME as T } from '../constants/mapPlatformTheme';
import {
  cardMessage,
  cardRows,
  cardScale,
  directionOf,
  eventKindLabel,
  eventStatus,
  formatCountdown,
  intentLabel,
  nextTickDelay,
  placeLabel,
  rowTag,
  stationEtaUrl,
  visibleEvents,
  type StationEtaResponse,
  type StationEvent,
} from './stationEtaModel';
import { wallClock } from '../../../lib/systemTime';
import { translateDashboardText } from '../utils/translateDashboardDisplay';

/** 最小可讀字級（畫布單位） */
const MIN_FONT = 10;

const pad2 = (n: number) => String(n).padStart(2, '0');
function clockText(ms: number): string {
  const d = wallClock(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function useCountdownTick(ats: number[], clock: ReturnType<typeof useOperatingClock>) {
  const [, force] = useReducer((n: number) => n + 1, 0);
  const atsKey = ats.join(',');
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const delay = nextTickDelay(ats, clock.operatingNow(), clock.rate, clock.advancing);
      timer = setTimeout(() => {
        force();
        schedule();
      }, delay);
    };
    schedule();
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (timer) clearTimeout(timer);
      force();
      schedule();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atsKey, clock]);
}

function directionColor(event: StationEvent): string {
  const dir = directionOf(event);
  return dir === 'up' ? T.accentBlue : dir === 'down' ? T.directionPurple : T.secondaryText;
}

/** 倒數；資料中斷時不把舊 ETA 當倒數 */
function countdownText(event: StationEvent, operatingNow: number): string {
  return event.time_state === 'stale' ? '--:--' : formatCountdown(event.at - operatingNow);
}

function PlaceIntent({ event, place, intentText, intentSize, placeSize, icon, gap, placeColor }: {
  event: StationEvent;
  place: string;
  intentText: string;
  intentSize: number;
  placeSize: number;
  icon: number;
  gap: number;
  placeColor: string;
}) {
  const ellipsis: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  return (
    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', minWidth: 0, lineHeight: 1.2 }}>
      <span data-eta-role="intent" style={{ ...ellipsis, maxWidth: '100%', color: directionColor(event), fontSize: intentSize, fontWeight: 500 }}>
        {intentText}
      </span>
      <span data-eta-role="place" style={{ display: 'inline-flex', alignItems: 'center', gap, minWidth: 0, maxWidth: '100%', color: placeColor, fontSize: placeSize }}>
        <MapPin size={icon} aria-hidden style={{ flexShrink: 0 }} />
        <span style={ellipsis}>{place}</span>
      </span>
    </span>
  );
}

export function StationEtaWidgetView({ widget }: { widget: StationEtaWidget }) {
  const { t, i18n } = useTranslation();
  const isEditMode = useIsEditMode();
  const tr = (text: string) => (!isEditMode ? translateDashboardText(text, i18n.language) : text);

  const url = stationEtaUrl(widget);
  const { data, loading, error } = useWidgetData({
    dataUrl: url || undefined,
    refreshMode: widget.refreshMode ?? 'event',
    refreshInterval: widget.refreshInterval,
    invalidateTags: widget.invalidateTags,
  });
  const clock = useOperatingClock();
  const response = (data[0] ?? null) as StationEtaResponse | null;
  const operatingNow = clock.operatingNow();
  const rows = cardRows(visibleEvents(response, operatingNow, widget.limit, widget.planKeepSeconds), operatingNow, widget.emphasisSeconds);
  useCountdownTick(rows.map((r) => r.event.at), clock);
  const message = cardMessage({ url, isEditMode, response, loading, error, rows: rows.length });

  const s = cardScale(widget.width, widget.height, widget.fontSize);
  const u = (n: number) => n * s;
  const fs = (n: number) => Math.max(MIN_FONT, n * s);
  const soft = T.secondaryText;
  const displayTitle = tr(widget.title || '');
  const [titleStation, ...titleRest] = displayTitle.split(' ');

  const buildRowTooltip = (event: StationEvent, place: string, intentText: string): string => {
    const kindText = tr(eventKindLabel(event));
    const sourceLabel = event.kind === 'live'
      ? t('dashboardExt.widgetChrome.liveEstimate', { defaultValue: '即時推估' })
      : t('dashboardExt.widgetChrome.plannedTime', { defaultValue: '計畫時刻' });
    const opSuffix = t('dashboardExt.widgetChrome.operatingTimeSuffix', { defaultValue: '（營運時間）' });
    return [
      `${event.vehicle_code} | ${event.trip_code}`,
      `${kindText} ${place} | ${intentText}`,
      `${sourceLabel} ${clockText(event.at)}${opSuffix}`,
    ].join('\n');
  };

  const card: CSSProperties = {
    width: '100%', height: '100%', boxSizing: 'border-box', padding: `0 ${u(12)}px`,
    background: widget.backgroundColor || T.cardBackground,
    border: `1px solid ${widget.borderColor || T.cardBorder}`,
    borderRadius: u(widget.borderRadius ?? 20),
    color: widget.color || T.primaryText,
    display: 'flex', flexDirection: 'column', overflow: 'hidden',
  };

  let body: ReactNode;
  if (message) {
    const msgText = translateDashboardText(message.text, i18n.language);
    const msgDetail = message.detail ? translateDashboardText(message.detail, i18n.language) : undefined;
    body = (
      <div
        title={msgDetail}
        style={{
          flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: u(4),
          fontSize: fs(18), textAlign: 'center', paddingBottom: u(10),
          color: message.tone === 'error' ? T.danger : message.tone === 'warn' ? T.warning : (widget.mutedColor || T.mutedText),
        }}
      >
        <span>{msgText}</span>
        {msgDetail && isEditMode && <span style={{ fontSize: fs(12), color: T.mutedText }}>{msgDetail}</span>}
      </div>
    );
  } else if (rows.length) {
    body = (
      <div
        style={{
          flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: u(6),
          overflowY: 'auto', paddingBottom: u(10), boxSizing: 'border-box',
        }}
      >
        {rows.map(({ event: row, big }) => {
          const place = tr(placeLabel(row, widget.stations));
          const intentText = tr(intentLabel(row));
          if (big) {
            const status = eventStatus(row, operatingNow);
            return (
              <div
                key={row.key}
                data-eta-role="hero"
                title={buildRowTooltip(row, place, intentText)}
                style={{
                  background: T.itemBackground, borderRadius: u(14), padding: `${u(8)}px ${u(12)}px`, minHeight: u(96),
                  boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                  flexShrink: 0, minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: u(6), fontSize: fs(18), color: soft, whiteSpace: 'nowrap', minWidth: 0 }}>
                  <BusFront size={u(16)} aria-hidden style={{ flexShrink: 0 }} />
                  <span style={{ flexShrink: 0 }}>{row.vehicle_code}</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', color: status.tone === 'stale' ? T.warning : soft }}>
                    {tr(status.text)}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: u(8), minWidth: 0 }}>
                  <span
                    style={{
                      fontSize: fs(48), fontWeight: 700, lineHeight: `${fs(52)}px`, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
                      color: row.time_state === 'stale' ? T.mutedText : T.primaryText, flexShrink: 0,
                    }}
                  >
                    {countdownText(row, operatingNow)}
                  </span>
                  <span style={{ minWidth: 0, display: 'flex', paddingBottom: u(4) }}>
                    <PlaceIntent event={row} place={place} intentText={intentText} intentSize={fs(20)} placeSize={fs(16)} icon={u(14)} gap={u(4)} placeColor={soft} />
                  </span>
                </div>
              </div>
            );
          }
          const tag = rowTag(row);
          return (
            <div
              key={row.key}
              data-eta-role="row"
              title={buildRowTooltip(row, place, intentText)}
              style={{
                display: 'flex', alignItems: 'center', gap: u(6), minHeight: u(46), padding: `0 ${u(10)}px`, borderRadius: u(12),
                background: T.itemBackground, whiteSpace: 'nowrap', flexShrink: 0, minWidth: 0, boxSizing: 'border-box', color: soft,
              }}
            >
              <BusFront size={u(16)} aria-hidden style={{ flexShrink: 0 }} />
              <span style={{ fontSize: fs(18), flexShrink: 0 }}>{row.vehicle_code}</span>
              <span
                style={{
                  fontSize: fs(26), fontWeight: 600, fontVariantNumeric: 'tabular-nums', flexShrink: 0,
                  color: row.time_state === 'stale' ? T.mutedText : T.primaryText,
                }}
              >
                {countdownText(row, operatingNow)}
              </span>
              <span style={{ fontSize: fs(14), flexShrink: 0, color: tag.tone === 'stale' ? T.warning : soft }}>{tr(tag.text)}</span>
              <span style={{ marginLeft: 'auto', minWidth: 0, display: 'flex' }}>
                <PlaceIntent event={row} place={place} intentText={intentText} intentSize={fs(16)} placeSize={fs(14)} icon={u(12)} gap={u(3)} placeColor={soft} />
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div
      title={
        response?.source
          ? t('dashboardExt.widgetChrome.sourcePrefix', { source: response.source, defaultValue: `資料：${response.source}` })
          : undefined
      }
      style={card}
    >
      <div style={{ height: u(44), display: 'flex', alignItems: 'center', gap: u(8), flexShrink: 0, minWidth: 0, whiteSpace: 'nowrap' }}>
        <BusFront size={u(18)} aria-hidden style={{ flexShrink: 0 }} />
        <span style={{ display: 'flex', alignItems: 'baseline', gap: u(6), minWidth: 0, overflow: 'hidden' }}>
          <span style={{ fontSize: fs(24), fontWeight: 600, flexShrink: 0 }}>{titleStation}</span>
          {titleRest.length > 0 && (
            <span style={{ fontSize: fs(20), fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis' }}>{titleRest.join(' ')}</span>
          )}
        </span>
        {error && response && (
          <span title={error} style={{ marginLeft: 'auto', fontSize: fs(14), color: T.warning, flexShrink: 0 }}>
            {t('dashboardExt.widgetChrome.updateFailed', { defaultValue: '更新失敗' })}
          </span>
        )}
      </div>
      {body}
    </div>
  );
}
