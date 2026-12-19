import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { enUS } from './en-US';
import { zhTW } from './zh-TW';

export type InstallerLocale = 'zh-TW' | 'en-US';

const installerI18n = i18n.createInstance();
void installerI18n.use(initReactI18next).init({
  resources: {
    'zh-TW': { translation: zhTW },
    'en-US': { translation: enUS },
  },
  lng: 'zh-TW',
  fallbackLng: 'zh-TW',
  initAsync: false,
  interpolation: { escapeValue: false },
});

export { installerI18n as i18n };
export default installerI18n;
