import { Button, SegmentedControl, TextInput } from '@ui';
import { LogIn } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { login } from '../api/client';
import { i18n, type InstallerLocale } from '../i18n';

/** 首頁：輸入一次共用密碼（＝更新倉庫密碼＝更新代理密碼），之後整個更新器都不再問 */
export function LoginPage({ onLoggedIn }: { onLoggedIn: () => void }) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [locale, setLocale] = useState(i18n.language);

  return (
    <div className="installer-login">
      <form
        className="installer-login-card"
        onSubmit={(ev) => {
          ev.preventDefault();
          setBusy(true);
          setError('');
          void login(password)
            .then((r) => (r.ok ? onLoggedIn() : setError(r.message)))
            .finally(() => setBusy(false));
        }}
      >
        <img src="/logo.svg" alt="" width={48} height={48} />
        <h1 className="text-headline-4 text-text-primary">{t('app.navTitle')}</h1>
        <label className="flex w-full flex-col gap-1">
          <span className="text-body-s-bold text-text-tertiary">{t('login.password')}</span>
          <TextInput
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(ev) => setPassword(ev.target.value)}
            aria-invalid={error ? true : undefined}
          />
        </label>
        <span className="min-h-[16px] self-start text-body-xs text-status-error-emphasis" role="alert">
          {error}
        </span>
        <Button type="submit" disabled={busy || !password} leadingIcon={<LogIn className="size-4" />}>
          {busy ? t('login.checking') : t('login.submit')}
        </Button>
      </form>
      <SegmentedControl
        label="Language"
        value={locale}
        onChange={(l) => {
          void i18n.changeLanguage(l as InstallerLocale);
          setLocale(l);
        }}
        options={[
          { id: 'zh-TW', label: t('app.langZh') },
          { id: 'en-US', label: t('app.langEn') },
        ]}
      />
    </div>
  );
}
