import { useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchSystemFoundationSettings } from '../features/system-foundation/api/systemFoundationSettingsApi'
import { useAuth } from '../features/access-control/AuthContext'
import {
  isAppLocale,
  readUserLocaleOverride,
  type AppLocale,
} from './localePreference'

/** 系統基礎設定的時區（登入後載入；還沒載入時用台北） */
let systemTimeZone = 'Asia/Taipei'

export function getSystemTimeZone(): string {
  return systemTimeZone
}

/**
 * 載入系統預設語系；若使用者有本機覆寫則不覆蓋。
 * 使用者自訂別名／名稱不經由此層翻譯。
 */
export function LocaleBootstrap({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation()
  // 設定要登入才讀得到：登入頁那一次讀不到，登入後要再讀，不然時區一直是預設的台北（BUG-093）
  const signedIn = Boolean(useAuth().user)

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    void fetchSystemFoundationSettings()
      .then((settings) => {
        if (cancelled) return
        if (settings.locale.timeZone) systemTimeZone = settings.locale.timeZone
        if (readUserLocaleOverride()) return
        const system = settings.locale.uiLocale
        if (isAppLocale(system) && i18n.language !== system) {
          void i18n.changeLanguage(system)
        }
      })
      .catch(() => {
        // 後端未就緒時沿用本機／預設語系
      })
    return () => {
      cancelled = true
    }
  }, [i18n, signedIn])

  return children
}

export async function applyUiLocale(locale: AppLocale): Promise<void> {
  const { default: i18n } = await import('./index')
  if (i18n.language !== locale) {
    await i18n.changeLanguage(locale)
  }
}
