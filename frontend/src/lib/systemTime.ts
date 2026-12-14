import { getSystemTimeZone } from '../i18n/LocaleBootstrap';

const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * 把某個時刻換成「系統時區的牆上時間」（BUG-093）：回傳的 Date 用 getHours()、getDate()、getDay()
 * 讀到的就是系統基礎設定時區的值，不是瀏覽器所在電腦的時區。只拿來顯示或算「當日第幾分鐘」，
 * 不要再拿它的 getTime() 當真正的時刻。
 */
export function wallClock(ms: number, tz = getSystemTimeZone()): Date {
  let format = formatters.get(tz);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formatters.set(tz, format);
  }
  const p: Record<string, number> = {};
  for (const part of format.formatToParts(new Date(ms))) p[part.type] = Number(part.value);
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, ((ms % 1000) + 1000) % 1000);
}
