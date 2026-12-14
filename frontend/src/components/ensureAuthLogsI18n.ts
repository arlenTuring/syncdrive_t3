import i18n from '../i18n';
import { enAuthLogs } from '../i18n/locales/sections/authLogs.en';
import { zhAuthLogs } from '../i18n/locales/sections/authLogs.zh';

i18n.addResourceBundle('zh-TW', 'translation', zhAuthLogs, true, false);
i18n.addResourceBundle('en-US', 'translation', enAuthLogs, true, false);

export { i18n };
