import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { enUS } from './en-US';
import { zhTW } from './zh-TW';

export type InstallerLocale = 'zh-TW' | 'en-US';

const LOCALE_KEY = 'syncdrive-installer.locale';
const savedLocale = (() => {
  // 內嵌在主系統時跟主系統的語言
  const asked = new URLSearchParams(window.location.search).get('lang');
  if (asked) return asked.startsWith('en') ? 'en-US' : 'zh-TW';
  try {
    return localStorage.getItem(LOCALE_KEY) === 'en-US' ? 'en-US' : 'zh-TW';
  } catch {
    return 'zh-TW';
  }
})();

const installerI18n = i18n.createInstance();
void installerI18n.use(initReactI18next).init({
  resources: {
    'zh-TW': { translation: zhTW },
    'en-US': { translation: enUS },
  },
  lng: savedLocale,
  fallbackLng: 'zh-TW',
  initAsync: false,
  interpolation: { escapeValue: false },
});

// 重新整理或重開更新器後沿用上次選的語言
installerI18n.on('languageChanged', (lng) => {
  try {
    localStorage.setItem(LOCALE_KEY, lng);
  } catch {
    /* 無痕模式等不能存就算了 */
  }
});

export { installerI18n as i18n };
export default installerI18n;
