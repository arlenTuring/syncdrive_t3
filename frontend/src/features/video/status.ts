import i18n from '../../i18n';
import { ensureMediaVideoLocales } from '../media-content/api';
import type { PlayerStats } from './LivePlayer';
import { translateVideoBackendText, type SourceOption, type VideoSourceItem } from './api';

ensureMediaVideoLocales();

export type Badge = { text: string; tone: 'zinc' | 'sky' | 'green' | 'red' | 'amber' };

export const BADGE_TONE: Record<Badge['tone'], string> = {
  zinc: 'bg-zinc-700/70 text-text-primary',
  sky: 'bg-surface-theme text-text-theme',
  green: 'bg-status-success-light text-status-success',
  red: 'bg-status-error-light text-status-error-emphasis',
  amber: 'bg-status-warning-light text-status-warning',
};

/**
 * 來源的上線狀態（實際探測結果；與「啟用」這個使用者指令分開）。
 * 狀態過期（太久沒更新）就是「狀態待更新」，不沿用上次的綠燈。
 */
export function onlineBadge(source: Pick<VideoSourceItem, 'enabled' | 'actualStatus'>): Badge {
  const st = source.actualStatus ?? {};
  if (!source.enabled) return { text: i18n.t('video.status.disabled'), tone: 'zinc' };
  if (st.stale || !st.state) return { text: i18n.t('video.status.pending'), tone: 'zinc' };
  if (st.state === 'online') return { text: i18n.t('video.status.online'), tone: 'green' };
  if (st.state === 'media_unavailable') return { text: i18n.t('video.status.mediaUnavailable'), tone: 'red' };
  if (st.state === 'offline' || st.state === 'error') return { text: i18n.t('video.status.offline'), tone: 'red' };
  return { text: i18n.t('video.status.pending'), tone: 'zinc' };
}

/** 錄影：設定（儲存錄影）與實際狀態分開；空間不足時保留設定、顯示暫停 */
export function recordingBadge(source: Pick<VideoSourceItem, 'enabled' | 'recordingEnabled' | 'actualStatus'>): Badge {
  const st = source.actualStatus ?? {};
  if (!source.recordingEnabled) return { text: i18n.t('video.status.notRecording'), tone: 'zinc' };
  if (!source.enabled) return { text: i18n.t('video.status.sourceDisabledNoRecord'), tone: 'zinc' };
  if (st.recording && !st.stale) return { text: i18n.t('video.status.recording'), tone: 'red' };
  if (st.reason?.startsWith('錄影暫停')) return { text: translateVideoBackendText(st.reason), tone: 'amber' };
  if (st.stale || !st.state) return { text: i18n.t('video.status.waitingToRecord'), tone: 'amber' };
  return { text: st.reason ? i18n.t('video.status.notRecordingWithReason', { reason: translateVideoBackendText(st.reason) }) : i18n.t('video.status.waitingToRecord'), tone: 'amber' };
}

export function optionStateLabel(state: SourceOption['state']): string {
  switch (state) {
    case 'online': return i18n.t('video.status.optionOnline');
    case 'offline': return i18n.t('video.status.offline');
    case 'unknown': return i18n.t('video.status.pending');
    case 'connecting': return i18n.t('video.status.connecting');
    case 'error': return i18n.t('video.status.configError');
    case 'disabled': return i18n.t('video.status.disabled');
    case 'deleted': return i18n.t('video.status.deleted');
    case 'media_unavailable': return i18n.t('video.status.mediaUnavailable');
  }
}

/** 監控格子的狀態列：來源狀態＋播放器實際狀態（錄影屬於來源設定，不在格子顯示開關） */
export function tileBadges(source: SourceOption | undefined, bound: boolean, stats: PlayerStats | null): Badge[] {
  if (!bound) return [{ text: i18n.t('video.status.tileUnbound'), tone: 'zinc' }];
  if (!source || source.deleted) return [{ text: i18n.t('video.status.tileSourceDeleted'), tone: 'red' }];
  if (!source.enabled) return [{ text: i18n.t('video.status.tileSourceDisabled'), tone: 'zinc' }];
  if (stats?.state === 'playing') return [{ text: i18n.t('video.status.tilePlaying'), tone: 'green' }];
  if (stats?.state === 'error') {
    const errText = stats.errorCode ? i18n.t(`video.playerError.${stats.errorCode}`) : (stats.error ? translateVideoBackendText(stats.error) : i18n.t('video.status.tileDisconnected'));
    return [{ text: errText, tone: 'red' }];
  }
  if (source.state === 'offline' || source.state === 'error') return [{ text: i18n.t('video.status.tileOfflineWaiting'), tone: 'red' }];
  return [{ text: i18n.t('video.status.connecting'), tone: 'sky' }];
}

/** 名稱膠囊的兩段：載具代號｜鏡頭名稱（名稱開頭已有代號就去掉，避免重複）；沒有代號只回名稱 */
export function pillLabelParts(name: string, vehicleCode: string | null | undefined): [string | null, string] {
  const code = vehicleCode?.trim();
  if (!code) return [null, name];
  const rest = name.startsWith(code) ? name.slice(code.length).trim() : name;
  return [code, rest || name];
}
